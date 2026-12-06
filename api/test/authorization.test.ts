/**
 * Users see only tasks in organizations they belong to, including R2 (critique S1):
 * docs/migration-0001.md §3. The R2 setup is the one that section describes: user X
 * belongs to organizations A and B, and caller Y only to A.
 *
 * Run with `pnpm test:api` (the compose database must be up: `pnpm db:up`).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addMember,
  createOrg,
  createProject,
  createTask,
  createUser,
  ids,
  setupApi,
  sorted,
} from './helpers.ts';

let X: string, Y: string, loner: string;
let orgA: string, orgB: string, projectA: string, projectB: string;
let tasksA: string[], tasksB: string[], deletedA: string;

const api = setupApi(async (pool) => {
  [X, Y, loner] = [await createUser(pool, 'X'), await createUser(pool, 'Y'), await createUser(pool, 'No orgs')];
  orgA = await createOrg(pool);
  orgB = await createOrg(pool);
  await addMember(pool, orgA, X, 'owner');
  await addMember(pool, orgB, X, 'owner');
  await addMember(pool, orgA, Y, 'viewer'); // the lowest role is enough to read

  const a = await createProject(pool, orgA, X, 'A project');
  const b = await createProject(pool, orgB, X, 'B project');
  projectA = a.id;
  projectB = b.id;
  tasksA = [
    await createTask(pool, a, { creatorId: X, assigneeId: X, dueInDays: -3 }),
    await createTask(pool, a, { creatorId: X, assigneeId: X }),
  ];
  tasksB = [
    await createTask(pool, b, { creatorId: X, assigneeId: X, dueInDays: -3 }),
    await createTask(pool, b, { creatorId: X, assigneeId: X }),
  ];
  deletedA = await createTask(pool, a, { creatorId: X, assigneeId: X, deletedBy: X });
});

const ASSIGNEE_TASKS = /* GraphQL */ `
  query ($task: ID!, $org: ID, $after: String) {
    task(id: $task) {
      assignee {
        assignedTasks(organizationId: $org, after: $after) { edges { node { id } } }
        memberships { organization { id } }
      }
    }
  }
`;

test('R2: a shared user’s assignedTasks lists only the caller’s organizations', async () => {
  const res = await api.gql(Y, ASSIGNEE_TASKS, { task: tasksA[0] });
  assert.equal(res.errors, undefined);
  assert.deepEqual(sorted(ids(res.data.task.assignee.assignedTasks)), sorted(tasksA));
});

test('R2: organizationId outside the caller’s organizations returns nothing', async () => {
  for (const org of [orgB, '00000000-0000-7000-8000-000000000000']) {
    const res = await api.gql(Y, ASSIGNEE_TASKS, { task: tasksA[0], org });
    assert.equal(res.errors, undefined);
    assert.deepEqual(ids(res.data.task.assignee.assignedTasks), [], `organizationId ${org}`);
  }
  const own = await api.gql(Y, ASSIGNEE_TASKS, { task: tasksA[0], org: orgA });
  assert.deepEqual(sorted(ids(own.data.task.assignee.assignedTasks)), sorted(tasksA));
});

test('R2: the caller’s own assignedTasks spans all their organizations', async () => {
  const res = await api.gql(X, `{ viewer { assignedTasks { edges { node { id } } } } }`);
  assert.equal(res.errors, undefined);
  assert.deepEqual(sorted(ids(res.data.viewer.assignedTasks)), sorted([...tasksA, ...tasksB]));
});

test('R2: memberships show only organizations the caller shares', async () => {
  const shared = await api.gql(Y, ASSIGNEE_TASKS, { task: tasksA[0] });
  assert.deepEqual(
    shared.data.task.assignee.memberships.map((m: { organization: { id: string } }) => m.organization.id),
    [orgA],
  );
  const own = await api.gql(X, `{ viewer { memberships { organization { id } role } } }`);
  assert.deepEqual(
    sorted(own.data.viewer.memberships.map((m: { organization: { id: string } }) => m.organization.id)),
    sorted([orgA, orgB]),
  );
});

test('another organization’s project and task come back as null, with no error', async () => {
  const res = await api.gql(
    Y,
    `query ($p: ID!, $t: ID!) { project(id: $p) { id } task(id: $t) { id } }`,
    { p: projectB, t: tasksB[0] },
  );
  assert.equal(res.errors, undefined);
  assert.deepEqual(res.data, { project: null, task: null });

  const visible = await api.gql(Y, `query ($p: ID!) { project(id: $p) { id } }`, { p: projectA });
  assert.equal(visible.data.project.id, projectA);
});

test('a forged cursor only moves the position, never the scope', async () => {
  const forged = Buffer.from('task:00000000-0000-0000-0000-000000000000').toString('base64url');
  const res = await api.gql(Y, ASSIGNEE_TASKS, { task: tasksA[0], after: forged });
  assert.equal(res.errors, undefined);
  assert.deepEqual(sorted(ids(res.data.task.assignee.assignedTasks)), sorted(tasksA));
});

test('soft-deleted tasks are neither listed nor fetchable by id', async () => {
  const res = await api.gql(
    X,
    `query ($t: ID!, $p: ID!) { task(id: $t) { id } project(id: $p) { tasks { edges { node { id } } } } }`,
    { t: deletedA, p: projectA },
  );
  assert.equal(res.data.task, null);
  assert.ok(!ids(res.data.project.tasks).includes(deletedA));
});

test('a user in no organization sees nothing', async () => {
  const res = await api.gql(
    loner,
    `query ($p: ID!) { viewer { assignedTasks { edges { node { id } } } memberships { role } } project(id: $p) { id } }`,
    { p: projectA },
  );
  assert.equal(res.errors, undefined);
  assert.deepEqual(res.data, { viewer: { assignedTasks: { edges: [] }, memberships: [] }, project: null });
});

test('requests without a known user are rejected before any resolver runs', async () => {
  for (const user of [null, 'not-a-uuid', '00000000-0000-7000-8000-000000000000']) {
    const res = await api.gql(user, `{ viewer { id } }`);
    assert.equal(res.status, 401, `x-user-id ${user}`);
    assert.equal(res.errors?.[0].extensions?.code, 'UNAUTHENTICATED');
    assert.equal(res.data, undefined);
  }
});
