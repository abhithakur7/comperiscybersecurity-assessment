/**
 * The task mutations (beyond the brief: docs/ASSUMPTIONS.md #11). For each one:
 * - it works for MEMBER and up, and writes its activity rows;
 * - a VIEWER of the task's organization is refused with FORBIDDEN;
 * - a caller from another organization gets NOT_FOUND, the same answer as for an id that
 *   doesn't exist;
 * - a refused mutation writes nothing: no task change and no activity row.
 * The last test proves the change and its activity row share one transaction.
 *
 * Run with `pnpm test:api` (the compose database must be up: `pnpm db:up`).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type pg from 'pg';
import {
  activityOf,
  addMember,
  createLabel,
  createOrg,
  createProject,
  createTask,
  createUser,
  ids,
  setupApi,
  writeCounts,
  type GqlResult,
  type Project,
} from './helpers.ts';

const MISSING = '00000000-0000-7000-8000-000000000000';

let owner: string, admin: string, member: string, viewer: string, outsider: string;
let project: Project, otherProject: Project;
let label1: string, label2: string, outsiderLabel: string;

const api = setupApi(async (pool) => {
  [owner, admin, member, viewer, outsider] = [
    await createUser(pool, 'Owner'),
    await createUser(pool, 'Admin'),
    await createUser(pool, 'Member'),
    await createUser(pool, 'Viewer'),
    await createUser(pool, 'Outsider'),
  ];
  const org = await createOrg(pool);
  await pool.query('update organization_settings set default_task_priority = 2 where organization_id = $1', [org]);
  for (const [user, role] of [
    [owner, 'owner'],
    [admin, 'admin'],
    [member, 'member'],
    [viewer, 'viewer'],
  ] as const) {
    await addMember(pool, org, user, role);
  }
  project = await createProject(pool, org, owner, 'Board');
  otherProject = await createProject(pool, org, owner, 'Other board'); // same organization
  label1 = await createLabel(pool, org, 'Bug');
  label2 = await createLabel(pool, org, 'Docs');

  // The outsider is an OWNER, but of another organization only.
  const outsiderOrg = await createOrg(pool);
  await addMember(pool, outsiderOrg, outsider, 'owner');
  outsiderLabel = await createLabel(pool, outsiderOrg, 'Theirs');
});

const TASK_FIELDS = /* GraphQL */ `
  id title description priority dueDate isOverdue
  status { id } assignee { id } creator { id } labels { id }
  deletedAt deletedBy { id }
`;
const CREATE = `mutation ($input: CreateTaskInput!) { createTask(input: $input) { ${TASK_FIELDS} } }`;
const UPDATE = `mutation ($id: ID!, $input: UpdateTaskInput!) { updateTask(id: $id, input: $input) { ${TASK_FIELDS} } }`;
const DELETE = `mutation ($id: ID!) { deleteTask(id: $id) { ${TASK_FIELDS} } }`;
const RESTORE = `mutation ($id: ID!) { restoreTask(id: $id) { ${TASK_FIELDS} } }`;

const LIST = /* GraphQL */ `
  query ($project: ID!, $filter: TaskFilter) {
    project(id: $project) {
      tasks(filter: $filter, first: 100) { edges { node { id } } }
      taskSummary { total byStatus { status { id } count } }
    }
  }
`;

/** The error code of a refused request, after checking it was refused with no data. */
function refusal(res: GqlResult): string | undefined {
  assert.equal(res.data, null, 'a refused mutation returns no data');
  assert.equal(res.errors?.length, 1);
  return res.errors![0].extensions?.code;
}

async function taskRow(pool: pg.Pool, id: string) {
  const { rows } = await pool.query('select * from tasks where id = $1', [id]);
  return rows[0];
}

async function list(project: Project, filter?: object) {
  const res = await api.gql(owner, LIST, { project: project.id, filter });
  assert.equal(res.errors, undefined);
  const counts = new Map<string, number>(
    res.data.project.taskSummary.byStatus.map((s: { status: { id: string }; count: number }) => [s.status.id, s.count]),
  );
  return { ids: ids(res.data.project.tasks), total: res.data.project.taskSummary.total as number, counts };
}

// ---------------------------------------------------------------------------
// createTask
// ---------------------------------------------------------------------------

test('createTask: a member creates a task with the defaults, and it is logged', async () => {
  const before = await list(project);
  const res = await api.gql(member, CREATE, { input: { projectId: project.id, title: '  Write the spec  ' } });
  assert.equal(res.errors, undefined);
  const task = res.data.createTask;
  assert.equal(task.title, 'Write the spec', 'the title is trimmed');
  assert.equal(task.status.id, project.status.backlog, 'the first column');
  assert.equal(task.priority, 'MEDIUM', "the organization's defaultTaskPriority");
  assert.equal(task.creator.id, member);
  assert.equal(task.assignee, null);
  assert.deepEqual(task.labels, []);
  assert.equal(task.deletedAt, null);

  assert.deepEqual(await activityOf(api.pool, task.id), [
    { actorId: member, action: 'created', field: null, oldValue: null, newValue: null },
  ]);
  const after = await list(project);
  assert.ok(after.ids.includes(task.id));
  assert.equal(after.total, before.total + 1);
});

test('createTask: every input field is stored', async () => {
  const input = {
    projectId: project.id,
    title: 'Fix login',
    description: 'Steps to reproduce',
    statusId: project.status.started,
    assigneeId: member,
    priority: 'URGENT',
    dueDate: '2027-01-15',
    labelIds: [label2, label1, label1], // duplicates are dropped
  };
  const res = await api.gql(admin, CREATE, { input });
  assert.equal(res.errors, undefined);
  const task = res.data.createTask;
  assert.equal(task.description, 'Steps to reproduce');
  assert.equal(task.status.id, project.status.started);
  assert.equal(task.assignee.id, member);
  assert.equal(task.priority, 'URGENT');
  assert.equal(task.dueDate, '2027-01-15');
  assert.deepEqual(task.labels.map((l: { id: string }) => l.id).sort(), [label1, label2].sort());
});

test('createTask: a viewer is refused, and nothing is written', async () => {
  const before = await writeCounts(api.pool);
  const res = await api.gql(viewer, CREATE, { input: { projectId: project.id, title: 'Nope' } });
  assert.equal(refusal(res), 'FORBIDDEN');
  assert.deepEqual(await writeCounts(api.pool), before);
});

test('createTask: another organization’s project is not found, the same as a missing one', async () => {
  const before = await writeCounts(api.pool);
  const other = await api.gql(outsider, CREATE, { input: { projectId: project.id, title: 'Nope' } });
  const missing = await api.gql(outsider, CREATE, { input: { projectId: MISSING, title: 'Nope' } });
  assert.equal(refusal(other), 'NOT_FOUND');
  assert.equal(refusal(missing), 'NOT_FOUND');
  assert.equal(other.errors![0].message, missing.errors![0].message);
  assert.deepEqual(await writeCounts(api.pool), before);
});

test('createTask: an id from another project or organization, or an empty title, is rejected', async () => {
  const before = await writeCounts(api.pool);
  const bad = {
    'a status of another project': { statusId: otherProject.status.started },
    'an assignee who is not a member': { assigneeId: outsider },
    'another organization’s label': { labelIds: [label1, outsiderLabel] },
    'a blank title': { title: '   ' },
  };
  for (const [name, fields] of Object.entries(bad)) {
    const res = await api.gql(member, CREATE, { input: { projectId: project.id, title: 'Task', ...fields } });
    assert.equal(refusal(res), 'BAD_USER_INPUT', name);
  }
  assert.deepEqual(await writeCounts(api.pool), before);
});

// ---------------------------------------------------------------------------
// updateTask
// ---------------------------------------------------------------------------

test('updateTask: one activity row per changed field, with the old and new value', async () => {
  const id = await createTask(api.pool, project, {
    creatorId: owner,
    assigneeId: member,
    priority: 1,
    labelIds: [label2],
  });
  const res = await api.gql(member, UPDATE, {
    id,
    input: {
      title: 'Renamed',
      priority: 'LOW', // its current value: no change, no row
      assigneeId: null, // an explicit null clears
      dueDate: '2027-03-01',
      labelIds: [label1],
    },
  });
  assert.equal(res.errors, undefined);
  const task = res.data.updateTask;
  assert.equal(task.title, 'Renamed');
  assert.equal(task.assignee, null);
  assert.equal(task.dueDate, '2027-03-01');
  assert.deepEqual(task.labels, [{ id: label1 }]);

  const rows = (await activityOf(api.pool, id)).sort((a, b) => a.field!.localeCompare(b.field!));
  assert.deepEqual(rows, [
    { actorId: member, action: 'updated', field: 'assignee', oldValue: member, newValue: null },
    { actorId: member, action: 'updated', field: 'dueDate', oldValue: null, newValue: '2027-03-01' },
    { actorId: member, action: 'updated', field: 'labels', oldValue: [label2], newValue: [label1] },
    { actorId: member, action: 'updated', field: 'title', oldValue: 'Task', newValue: 'Renamed' },
  ]);
});

test('updateTask: moving to another column (statusId only) moves the task and logs it', async () => {
  // Overdue in its first column; Done is a completed category, so it stops being overdue.
  const id = await createTask(api.pool, project, { creatorId: owner, category: 'unstarted', dueInDays: -3 });
  const { unstarted: from, completed: to } = project.status;
  const before = await list(project);

  const res = await api.gql(owner, UPDATE, { id, input: { statusId: to } });
  assert.equal(res.errors, undefined);
  assert.equal(res.data.updateTask.status.id, to);
  assert.equal(res.data.updateTask.isOverdue, false);

  const source = await list(project, { statusIds: [from] });
  const target = await list(project, { statusIds: [to] });
  assert.ok(!source.ids.includes(id), 'gone from the old column');
  assert.ok(target.ids.includes(id), 'in the new column');
  const after = await list(project);
  assert.equal(after.counts.get(from), before.counts.get(from)! - 1);
  assert.equal(after.counts.get(to), before.counts.get(to)! + 1);
  assert.equal(after.total, before.total);

  assert.deepEqual(await activityOf(api.pool, id), [
    { actorId: owner, action: 'updated', field: 'status', oldValue: from, newValue: to },
  ]);
});

test('updateTask: an update that changes nothing writes nothing', async () => {
  const id = await createTask(api.pool, project, { creatorId: owner, priority: 3 });
  const before = await taskRow(api.pool, id);
  const res = await api.gql(member, UPDATE, { id, input: { title: 'Task', priority: 'HIGH' } });
  assert.equal(res.errors, undefined);
  assert.deepEqual(await taskRow(api.pool, id), before, 'updatedAt included');
  assert.deepEqual(await activityOf(api.pool, id), []);
});

test('an id in uppercase is the same id: re-sending current values writes nothing, and project(id:) finds it', async () => {
  const id = await createTask(api.pool, project, { creatorId: owner, category: 'started', labelIds: [label1] });
  const before = await taskRow(api.pool, id);
  const res = await api.gql(member, UPDATE, {
    id: id.toUpperCase(),
    input: { statusId: project.status.started.toUpperCase(), labelIds: [label1.toUpperCase()] },
  });
  assert.equal(res.errors, undefined);
  assert.deepEqual(await taskRow(api.pool, id), before, 'updatedAt included');
  assert.deepEqual(await activityOf(api.pool, id), []);

  const found = await api.gql(member, 'query ($id: ID!) { project(id: $id) { id } }', { id: project.id.toUpperCase() });
  assert.deepEqual(found.data, { project: { id: project.id } });
});

test('updateTask: two label changes in one request each answer with the labels they wrote', async () => {
  const id = await createTask(api.pool, project, { creatorId: owner });
  // Root mutation fields run one after the other, so b reads its labels after a has read its own.
  const TWO_UPDATES = /* GraphQL */ `
    mutation ($id: ID!, $a: [ID!], $b: [ID!]) {
      a: updateTask(id: $id, input: { labelIds: $a }) { labels { id } }
      b: updateTask(id: $id, input: { labelIds: $b }) { labels { id } }
    }
  `;
  const res = await api.gql(member, TWO_UPDATES, { id, a: [label1], b: [label2] });
  assert.equal(res.errors, undefined);
  assert.deepEqual(res.data.a.labels, [{ id: label1 }]);
  assert.deepEqual(res.data.b.labels, [{ id: label2 }]);
  const { rows } = await api.pool.query('select label_id as id from task_labels where task_id = $1', [id]);
  assert.deepEqual(rows, [{ id: label2 }], 'what the database holds');
});

test('updateTask: a viewer is refused; another organization and a deleted task are not found', async () => {
  const live = await createTask(api.pool, project, { creatorId: owner });
  const deleted = await createTask(api.pool, project, { creatorId: owner, deletedBy: owner });
  const before = { live: await taskRow(api.pool, live), deleted: await taskRow(api.pool, deleted) };
  const input = { title: 'Changed', statusId: project.status.completed };

  assert.equal(refusal(await api.gql(viewer, UPDATE, { id: live, input })), 'FORBIDDEN');
  const other = await api.gql(outsider, UPDATE, { id: live, input });
  const missing = await api.gql(outsider, UPDATE, { id: MISSING, input });
  assert.equal(refusal(other), 'NOT_FOUND');
  assert.equal(other.errors![0].message, missing.errors![0].message);
  assert.equal(refusal(await api.gql(owner, UPDATE, { id: deleted, input })), 'NOT_FOUND');

  assert.deepEqual(await taskRow(api.pool, live), before.live);
  assert.deepEqual(await taskRow(api.pool, deleted), before.deleted);
  assert.deepEqual([...(await activityOf(api.pool, live)), ...(await activityOf(api.pool, deleted))], []);
});

test('updateTask: a wrong id, an empty title or a null status is rejected, and nothing is written', async () => {
  const id = await createTask(api.pool, project, { creatorId: owner });
  const before = await taskRow(api.pool, id);
  const bad = {
    'a status of another project': { statusId: otherProject.status.completed },
    'an assignee who is not a member': { assigneeId: outsider },
    'another organization’s label': { labelIds: [outsiderLabel] },
    'an empty title': { title: '' },
    'a null title': { title: null },
    'a null status': { statusId: null },
    'a null priority': { priority: null },
  };
  for (const [name, input] of Object.entries(bad)) {
    // Each is sent together with a valid change, which must not be written either.
    const res = await api.gql(member, UPDATE, { id, input: { description: 'Changed', ...input } });
    assert.equal(refusal(res), 'BAD_USER_INPUT', name);
  }
  assert.deepEqual(await taskRow(api.pool, id), before);
  assert.deepEqual(await activityOf(api.pool, id), []);
});

test('a viewer can’t be assigned a task; a member, admin or owner can', async () => {
  // Creating with a viewer as assignee writes nothing.
  const before = await writeCounts(api.pool);
  const create = await api.gql(member, CREATE, { input: { projectId: project.id, title: 'Task', assigneeId: viewer } });
  assert.equal(refusal(create), 'BAD_USER_INPUT');
  assert.match(create.errors![0].message, /viewer/);
  assert.deepEqual(await writeCounts(api.pool), before);

  // Reassigning to a viewer leaves the assignee as it was, with no activity row.
  const id = await createTask(api.pool, project, { creatorId: owner, assigneeId: member });
  const update = await api.gql(owner, UPDATE, { id, input: { assigneeId: viewer } });
  assert.equal(refusal(update), 'BAD_USER_INPUT');
  assert.equal((await taskRow(api.pool, id)).assignee_id, member);
  assert.deepEqual(await activityOf(api.pool, id), []);

  // Every role from MEMBER up can be assigned.
  for (const assignee of [member, admin, owner]) {
    const res = await api.gql(owner, UPDATE, { id, input: { assigneeId: assignee } });
    assert.equal(res.errors, undefined);
    assert.equal(res.data.updateTask.assignee.id, assignee);
  }
});

test('updateTask: an assignee who has since become a viewer can be re-sent, and the rest of the update is saved', async () => {
  const demoted = await createUser(api.pool, 'Demoted');
  await addMember(api.pool, project.orgId, demoted, 'member');
  const id = await createTask(api.pool, project, { creatorId: owner, assigneeId: demoted });
  await api.pool.query("update organization_members set role = 'viewer' where user_id = $1", [demoted]);

  // A client that sends the whole task back sends the assignee unchanged.
  const res = await api.gql(owner, UPDATE, { id, input: { assigneeId: demoted, title: 'Renamed' } });
  assert.equal(res.errors, undefined);
  assert.equal(res.data.updateTask.title, 'Renamed');
  assert.equal(res.data.updateTask.assignee.id, demoted);
  assert.deepEqual(await activityOf(api.pool, id), [
    { actorId: owner, action: 'updated', field: 'title', oldValue: 'Task', newValue: 'Renamed' },
  ]);
});

// ---------------------------------------------------------------------------
// deleteTask
// ---------------------------------------------------------------------------

test('deleteTask: soft-deletes the task, hides it from every query, and logs it', async () => {
  const id = await createTask(api.pool, project, { creatorId: owner });
  const before = await list(project);
  const res = await api.gql(member, DELETE, { id });
  assert.equal(res.errors, undefined);
  assert.notEqual(res.data.deleteTask.deletedAt, null);
  assert.equal(res.data.deleteTask.deletedBy.id, member);

  const read = await api.gql(owner, `query ($id: ID!) { task(id: $id) { id } }`, { id });
  assert.equal(read.data.task, null);
  const after = await list(project);
  assert.ok(!after.ids.includes(id));
  assert.equal(after.total, before.total - 1);

  const row = await taskRow(api.pool, id);
  assert.equal(row.deleted_by_id, member, 'the row is kept');
  assert.deepEqual(await activityOf(api.pool, id), [
    { actorId: member, action: 'deleted', field: null, oldValue: null, newValue: null },
  ]);
});

test('deleteTask: a viewer is refused; another organization and a second delete are not found', async () => {
  const id = await createTask(api.pool, project, { creatorId: owner });
  const deleted = await createTask(api.pool, project, { creatorId: owner, deletedBy: owner });
  const before = await writeCounts(api.pool);

  assert.equal(refusal(await api.gql(viewer, DELETE, { id })), 'FORBIDDEN');
  const other = await api.gql(outsider, DELETE, { id });
  const missing = await api.gql(outsider, DELETE, { id: MISSING });
  assert.equal(refusal(other), 'NOT_FOUND');
  assert.equal(other.errors![0].message, missing.errors![0].message);
  assert.equal(refusal(await api.gql(owner, DELETE, { id: deleted })), 'NOT_FOUND');

  assert.deepEqual(await writeCounts(api.pool), before);
  assert.equal((await taskRow(api.pool, id)).deleted_at, null);
});

// ---------------------------------------------------------------------------
// restoreTask
// ---------------------------------------------------------------------------

test('restoreTask: an admin restores a deleted task, and it is logged', async () => {
  const id = await createTask(api.pool, project, { creatorId: owner, deletedBy: member });
  const res = await api.gql(admin, RESTORE, { id });
  assert.equal(res.errors, undefined);
  assert.equal(res.data.restoreTask.deletedAt, null);
  assert.equal(res.data.restoreTask.deletedBy, null);
  assert.ok((await list(project)).ids.includes(id), 'listed again');
  assert.deepEqual(await activityOf(api.pool, id), [
    { actorId: admin, action: 'restored', field: null, oldValue: null, newValue: null },
  ]);
});

test('restoreTask: a member or viewer is refused, another organization is not found, a live task is rejected', async () => {
  const deleted = await createTask(api.pool, project, { creatorId: owner, deletedBy: owner });
  const live = await createTask(api.pool, project, { creatorId: owner });
  const before = await writeCounts(api.pool);

  assert.equal(refusal(await api.gql(member, RESTORE, { id: deleted })), 'FORBIDDEN', 'ADMIN and up');
  assert.equal(refusal(await api.gql(viewer, RESTORE, { id: deleted })), 'FORBIDDEN');
  const other = await api.gql(outsider, RESTORE, { id: deleted });
  const missing = await api.gql(outsider, RESTORE, { id: MISSING });
  assert.equal(refusal(other), 'NOT_FOUND');
  assert.equal(other.errors![0].message, missing.errors![0].message);
  assert.equal(refusal(await api.gql(owner, RESTORE, { id: live })), 'BAD_USER_INPUT');

  assert.deepEqual(await writeCounts(api.pool), before);
});

// ---------------------------------------------------------------------------
// One transaction
// ---------------------------------------------------------------------------

test('the change and its activity row are one transaction: a failed activity write undoes the change', async () => {
  const id = await createTask(api.pool, project, { creatorId: owner });
  const before = { row: await taskRow(api.pool, id), counts: await writeCounts(api.pool) };
  // Only in this throwaway test database: every activity insert fails.
  await api.pool.query(`
    create function fail_activity() returns trigger language plpgsql as $$
    begin raise exception 'activity write failed (test)'; end $$;
    create trigger fail_activity before insert on task_activities execute function fail_activity();
  `);
  try {
    const attempts = [
      ['createTask', () => api.gql(member, CREATE, { input: { projectId: project.id, title: 'Never' } })],
      [
        'updateTask',
        () => api.gql(member, UPDATE, { id, input: { title: 'Never', statusId: project.status.started } }),
      ],
      ['deleteTask', () => api.gql(member, DELETE, { id })],
    ] as const;
    for (const [name, attempt] of attempts) {
      const res = await attempt();
      assert.equal(res.data, null, name);
      assert.equal(res.errors?.[0].message, 'Unexpected error.', `${name}: masked, as for any database failure`);
    }
  } finally {
    await api.pool.query('drop trigger fail_activity on task_activities; drop function fail_activity();');
  }
  assert.deepEqual(await taskRow(api.pool, id), before.row);
  assert.deepEqual(await writeCounts(api.pool), before.counts);
});
