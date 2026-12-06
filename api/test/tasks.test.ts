/**
 * Filtering, cursor pagination, the overdue rule and the summary. Each check compares the
 * API with an oracle computed in the test from the same task specs.
 *
 * Run with `pnpm test:api` (the compose database must be up: `pnpm db:up`).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StatusCategory } from '../../db/schema.ts';
import {
  addMember,
  createOrg,
  createProject,
  createTask,
  createUser,
  ids,
  setupApi,
  sorted,
  type Project,
  type TaskSpec,
} from './helpers.ts';

const PRIORITY = ['NONE', 'LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const FINISHED: StatusCategory[] = ['completed', 'canceled'];

let owner: string, u1: string, u2: string;
let board: Project, paging: Project;
let today: string;
/** The board's tasks: id plus the spec it was made from. */
let specs: (TaskSpec & { id: string })[];
let pagingIds: string[];
let tz: { kiritimati: string; pagoPago: string; noSettings: string };

const api = setupApi(async (pool) => {
  owner = await createUser(pool, 'Owner');
  u1 = await createUser(pool, 'U1');
  u2 = await createUser(pool, 'U2');
  const org = await createOrg(pool); // UTC
  for (const [user, role] of [
    [owner, 'owner'],
    [u1, 'member'],
    [u2, 'member'],
  ] as const) {
    await addMember(pool, org, user, role);
  }
  board = await createProject(pool, org, owner, 'Board');
  const rows: TaskSpec[] = [
    { creatorId: owner, category: 'backlog', assigneeId: u1, priority: 0, dueInDays: null },
    { creatorId: owner, category: 'unstarted', assigneeId: u1, priority: 3, dueInDays: -2 },
    { creatorId: owner, category: 'unstarted', assigneeId: u2, priority: 4, dueInDays: 0 }, // due today: not overdue
    { creatorId: owner, category: 'started', assigneeId: u2, priority: 2, dueInDays: -1 },
    { creatorId: owner, category: 'started', assigneeId: null, priority: 1, dueInDays: 5 },
    { creatorId: owner, category: 'completed', assigneeId: u1, priority: 3, dueInDays: -10 }, // finished
    { creatorId: owner, category: 'canceled', assigneeId: null, priority: 0, dueInDays: -4 }, // finished
    { creatorId: owner, category: 'unstarted', assigneeId: null, priority: 4, dueInDays: -7 },
    { creatorId: owner, category: 'started', assigneeId: u1, priority: 2, dueInDays: 10 },
    { creatorId: owner, category: 'backlog', assigneeId: u2, priority: 1, dueInDays: -1 }, // backlog is still open
    { creatorId: owner, category: 'completed', assigneeId: u2, priority: 0, dueInDays: null },
  ];
  specs = [];
  for (const spec of rows) specs.push({ ...spec, id: await createTask(pool, board, spec) });
  // Soft-deleted: must never appear or be counted.
  await createTask(pool, board, { creatorId: owner, assigneeId: u1, priority: 3, dueInDays: -2, deletedBy: owner });

  paging = await createProject(pool, org, owner, 'Paging');
  pagingIds = [];
  for (let i = 0; i < 23; i++) pagingIds.push(await createTask(pool, paging, { creatorId: owner }));

  // Kiritimati is UTC+14 and Pago Pago UTC-11, so their dates always differ by 1 or 2 days.
  const kiritimati = await createOrg(pool, { timezone: 'Pacific/Kiritimati' });
  const pagoPago = await createOrg(pool, { timezone: 'Pacific/Pago_Pago' });
  const noSettings = await createOrg(pool, { settings: false });
  tz = { kiritimati: '', pagoPago: '', noSettings: '' };
  const yesterdayInKiritimati = { dueInDays: -1, timezone: 'Pacific/Kiritimati' };
  for (const [key, orgId] of [
    ['kiritimati', kiritimati],
    ['pagoPago', pagoPago],
    ['noSettings', noSettings],
  ] as const) {
    await addMember(pool, orgId, u1, 'owner');
    const project = await createProject(pool, orgId, u1);
    // The same calendar date in every organization: yesterday in Kiritimati.
    tz[key] = await createTask(pool, project, { creatorId: u1, assigneeId: u1, ...yesterdayInKiritimati });
    await createTask(pool, project, { creatorId: u1, assigneeId: u1, category: 'completed', dueInDays: -30 });
  }

  const {
    rows: [row],
  } = await pool.query<{ d: string }>(`select (now() at time zone 'UTC')::date::text as d`);
  today = row.d;
});

/** The overdue rule, applied to a spec in the UTC organization. */
const isOverdue = (s: TaskSpec) =>
  s.dueInDays != null && s.dueInDays < 0 && !FINISHED.includes(s.category ?? 'unstarted');
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const BOARD_TASKS = /* GraphQL */ `
  query ($project: ID!, $filter: TaskFilter, $first: Int, $after: String) {
    project(id: $project) {
      tasks(filter: $filter, first: $first, after: $after) {
        edges { cursor node { id isOverdue } }
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
      }
    }
  }
`;

async function listBoard(filter: Record<string, unknown>) {
  const res = await api.gql(owner, BOARD_TASKS, { project: board.id, filter, first: 100 });
  assert.equal(res.errors, undefined, JSON.stringify(res.errors));
  return res.data.project.tasks;
}

test('each filter returns exactly the matching tasks', async () => {
  const cases: [string, Record<string, unknown>, (s: TaskSpec) => boolean][] = [
    ['no filter', {}, () => true],
    ['one status', { statusIds: [board.status.unstarted] }, (s) => s.category === 'unstarted'],
    [
      'two statuses',
      { statusIds: [board.status.backlog, board.status.completed] },
      (s) => ['backlog', 'completed'].includes(s.category!),
    ],
    ['empty status list', { statusIds: [] }, () => false],
    ['one assignee', { assigneeIds: [u1] }, (s) => s.assigneeId === u1],
    ['unassigned only', { assigneeIds: [null] }, (s) => s.assigneeId === null],
    ['assignee or unassigned', { assigneeIds: [u2, null] }, (s) => s.assigneeId === u2 || s.assigneeId === null],
    ['priorities', { priorities: ['HIGH', 'URGENT'] }, (s) => s.priority! >= 3],
    ['due after (inclusive)', { dueAfter: addDays(today, -1) }, (s) => s.dueInDays != null && s.dueInDays >= -1],
    ['due before (inclusive)', { dueBefore: today }, (s) => s.dueInDays != null && s.dueInDays <= 0],
    [
      'due range',
      { dueAfter: addDays(today, -2), dueBefore: addDays(today, 5) },
      (s) => s.dueInDays != null && s.dueInDays >= -2 && s.dueInDays <= 5,
    ],
    ['overdue', { overdue: true }, isOverdue],
    ['not overdue', { overdue: false }, (s) => !isOverdue(s)],
    [
      'combined',
      { assigneeIds: [u1], overdue: true, priorities: ['HIGH'] },
      (s) => s.assigneeId === u1 && isOverdue(s) && s.priority === 3,
    ],
  ];
  for (const [name, filter, matches] of cases) {
    const listed = await listBoard(filter);
    assert.deepEqual(sorted(ids(listed)), sorted(specs.filter(matches).map((s) => s.id)), name);
  }
});

test('isOverdue on each task matches the rule', async () => {
  const listed = await listBoard({});
  const byId = new Map(specs.map((s) => [s.id, s]));
  for (const { node } of listed.edges) assert.equal(node.isOverdue, isOverdue(byId.get(node.id)!), node.id);
});

test('pages walk every task exactly once, in id order', async () => {
  const seen: string[] = [];
  const sizes: number[] = [];
  let after: string | null = null;
  for (;;) {
    const res = await api.gql(owner, BOARD_TASKS, { project: paging.id, first: 5, after });
    assert.equal(res.errors, undefined);
    const { edges, pageInfo } = res.data.project.tasks;
    sizes.push(edges.length);
    seen.push(...ids({ edges }));
    assert.equal(pageInfo.hasPreviousPage, false);
    assert.equal(pageInfo.startCursor, edges[0].cursor);
    assert.equal(pageInfo.endCursor, edges.at(-1).cursor);
    if (!pageInfo.hasNextPage) break;
    after = pageInfo.endCursor;
  }
  assert.deepEqual(sizes, [5, 5, 5, 5, 3]);
  assert.deepEqual(seen, sorted(pagingIds)); // UUID text order is Postgres's uuid order
});

test('an empty page has null cursors', async () => {
  const res = await api.gql(owner, BOARD_TASKS, { project: board.id, filter: { statusIds: [] } });
  assert.deepEqual(res.data.project.tasks, {
    edges: [],
    pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
  });
});

test('bad arguments are rejected with BAD_USER_INPUT', async () => {
  const cases: Record<string, unknown>[] = [
    { first: 0 },
    { first: 101 },
    { after: 'not-a-cursor' },
    { after: Buffer.from('task:not-a-uuid').toString('base64url') },
    { filter: { statusIds: ['not-a-uuid'] } },
    { filter: { assigneeIds: ['not-a-uuid'] } },
  ];
  for (const vars of cases) {
    const res = await api.gql(owner, BOARD_TASKS, { project: board.id, ...vars });
    assert.equal(res.errors?.[0].extensions?.code, 'BAD_USER_INPUT', JSON.stringify(vars));
  }
  const badId = await api.gql(owner, `{ project(id: "42") { id } }`);
  assert.equal(badId.errors?.[0].extensions?.code, 'BAD_USER_INPUT');
});

test('Date inputs must be real calendar dates', async () => {
  for (const dueAfter of ['2026-02-30', '2026-13-01', '24/12/2026', 20261224]) {
    const res = await api.gql(owner, BOARD_TASKS, { project: board.id, filter: { dueAfter } });
    assert.ok(res.errors?.length, `dueAfter ${dueAfter} was accepted`);
  }
  const literal = await api.gql(
    owner,
    `query ($p: ID!) { project(id: $p) { tasks(filter: { dueBefore: "2026-02-30" }) { edges { cursor } } } }`,
    { p: board.id },
  );
  assert.ok(literal.errors?.length, 'a bad Date literal was accepted');
  const valid = await api.gql(
    owner,
    `query ($p: ID!) { project(id: $p) { tasks(filter: { dueBefore: "2026-02-28" }) { edges { cursor } } } }`,
    { p: board.id },
  );
  assert.equal(valid.errors, undefined);
});

test('overdue follows each organization’s timezone, and UTC when settings are missing', async () => {
  const res = await api.gql(
    u1,
    `{ all: viewer { assignedTasks(first: 100) { edges { node { id isOverdue } } } }
       overdue: viewer { assignedTasks(first: 100, filter: { overdue: true }) { edges { node { id } } } } }`,
  );
  assert.equal(res.errors, undefined);
  const flag = new Map(
    res.data.all.assignedTasks.edges.map((e: { node: { id: string; isOverdue: boolean } }) => [
      e.node.id,
      e.node.isOverdue,
    ]),
  );
  // Due yesterday in Kiritimati: overdue there; in Pago Pago that date is today or tomorrow.
  assert.equal(flag.get(tz.kiritimati), true);
  assert.equal(flag.get(tz.pagoPago), false);
  // No settings row: listed, and judged in UTC, where Kiritimati's yesterday is today or yesterday.
  assert.ok(flag.has(tz.noSettings), 'a task in an organization without settings was hidden');
  const overdueIds = ids(res.data.overdue.assignedTasks);
  assert.ok(overdueIds.includes(tz.kiritimati) && !overdueIds.includes(tz.pagoPago));
});

const SUMMARY = /* GraphQL */ `
  query ($project: ID!, $filter: TaskFilter) {
    project(id: $project) {
      taskSummary(filter: $filter) {
        total
        overdue
        byStatus { status { id category } count }
        byPriority { priority count }
        byAssignee { assignee { id } count }
      }
      tasks(filter: $filter, first: 100) { edges { node { id isOverdue } } }
    }
  }
`;

test('the summary counts exactly the tasks the same filter lists', async () => {
  const filters: [Record<string, unknown> | null, (s: TaskSpec) => boolean][] = [
    [null, () => true],
    [{ assigneeIds: [u1] }, (s) => s.assigneeId === u1],
    [{ overdue: true }, isOverdue],
    [{ statusIds: [] }, () => false],
  ];
  for (const [filter, matches] of filters) {
    const res = await api.gql(owner, SUMMARY, { project: board.id, filter });
    assert.equal(res.errors, undefined, JSON.stringify(res.errors));
    const { taskSummary: summary, tasks } = res.data.project;
    const expected = specs.filter(matches);
    const label = JSON.stringify(filter);

    // Against the list the same filter returns...
    assert.equal(summary.total, tasks.edges.length, label);
    assert.equal(
      summary.overdue,
      tasks.edges.filter((e: { node: { isOverdue: boolean } }) => e.node.isOverdue).length,
      label,
    );
    // ...and against the oracle.
    assert.equal(summary.total, expected.length, label);
    assert.equal(summary.overdue, expected.filter(isOverdue).length, label);

    // Every column in board order, including empty ones.
    assert.deepEqual(
      summary.byStatus.map((s: { status: { category: string }; count: number }) => [s.status.category, s.count]),
      (['backlog', 'unstarted', 'started', 'completed', 'canceled'] as const).map((c) => [
        c.toUpperCase(),
        expected.filter((s) => s.category === c).length,
      ]),
      label,
    );
    // Every priority, NONE to URGENT, including empty ones.
    assert.deepEqual(
      summary.byPriority.map((p: { priority: string; count: number }) => [p.priority, p.count]),
      PRIORITY.map((name, value) => [name, expected.filter((s) => s.priority === value).length]),
      label,
    );
    // Assignees with tasks, null for unassigned, most tasks first.
    const counts = new Map<string | null, number>();
    for (const s of expected) counts.set(s.assigneeId ?? null, (counts.get(s.assigneeId ?? null) ?? 0) + 1);
    const byAssignee: { assignee: { id: string } | null; count: number }[] = summary.byAssignee;
    assert.deepEqual(new Map(byAssignee.map((a) => [a.assignee?.id ?? null, a.count])), counts, label);
    const order = byAssignee.map((a) => a.count);
    assert.deepEqual(
      order,
      [...order].sort((a, b) => b - a),
      `${label}: byAssignee order`,
    );
  }
});
