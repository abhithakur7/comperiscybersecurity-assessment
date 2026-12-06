/**
 * Critique N1: "a board column of 50 tasks that asks for status, assignee, creator, labels
 * and isOverdue costs ... about 300 queries, with naive resolvers". This counts the SQL
 * statements the API actually sends for that request, and checks that the count doesn't
 * grow with the page size.
 *
 * Run with `pnpm test:api` (the compose database must be up: `pnpm db:up`).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMember, createLabel, createOrg, createProject, createTask, createUser, setupApi } from './helpers.ts';

let viewer: string;
let projectId: string;

const api = setupApi(async (pool) => {
  const org = await createOrg(pool);
  const people: string[] = [];
  for (let i = 0; i < 6; i++) {
    const user = await createUser(pool, `Person ${i}`);
    await addMember(pool, org, user, i === 0 ? 'owner' : 'member');
    people.push(user);
  }
  viewer = people[0];
  const labels = [
    await createLabel(pool, org, 'bug'),
    await createLabel(pool, org, 'feature'),
    await createLabel(pool, org, 'chore'),
  ];
  const project = await createProject(pool, org, viewer, 'Board');
  projectId = project.id;
  const categories = ['backlog', 'unstarted', 'started', 'completed', 'canceled'] as const;
  // 60 tasks with varied assignees, creators, statuses, due dates and two labels each,
  // so every field the query asks for has real rows behind it.
  for (let i = 0; i < 60; i++) {
    await createTask(pool, project, {
      creatorId: people[i % 6],
      assigneeId: i % 7 === 0 ? null : people[(i + 1) % 6],
      category: categories[i % 5],
      priority: i % 5,
      dueInDays: (i % 9) - 4,
      labelIds: [labels[i % 3], labels[(i + 1) % 3]],
    });
  }
});

/** The critique's example: one board page with status, assignee, creator, labels and isOverdue. */
const BOARD_PAGE = /* GraphQL */ `
  query ($project: ID!, $first: Int!) {
    project(id: $project) {
      tasks(first: $first) {
        edges {
          node {
            id
            title
            isOverdue
            status { name category }
            assignee { name }
            creator { name }
            labels { name }
            project { name }
          }
        }
      }
    }
  }
`;

async function countQueries(query: string, variables: Record<string, unknown>) {
  api.queries.length = 0;
  const res = await api.gql(viewer, query, variables);
  assert.equal(res.errors, undefined, JSON.stringify(res.errors));
  return { res, statements: [...api.queries] };
}

test('a board page costs the same few queries at 5 tasks and at 50', async (t) => {
  const small = await countQueries(BOARD_PAGE, { project: projectId, first: 5 });
  const large = await countQueries(BOARD_PAGE, { project: projectId, first: 50 });
  assert.equal(small.res.data.project.tasks.edges.length, 5);
  assert.equal(large.res.data.project.tasks.edges.length, 50);

  t.diagnostic(`queries for 5 tasks: ${small.statements.length}; for 50 tasks: ${large.statements.length}`);
  for (const sql of large.statements) t.diagnostic(sql.replace(/\s+/g, ' ').slice(0, 110));

  assert.equal(large.statements.length, small.statements.length, 'the query count grew with the page size');
  // Caller + memberships, the project, the page (with status and isOverdue), users, labels.
  assert.equal(large.statements.length, 5);
  // Every task in the page had an assignee or creator, and labels, to load.
  const nodes = large.res.data.project.tasks.edges.map((e: { node: object }) => e.node);
  assert.ok(nodes.every((n: { creator: unknown; labels: unknown[] }) => n.creator && n.labels.length === 2));
});

test('the summary costs a fixed number of queries', async (t) => {
  const { statements, res } = await countQueries(
    /* GraphQL */ `
      query ($project: ID!) {
        project(id: $project) {
          taskSummary {
            total
            overdue
            byStatus { status { name } count }
            byPriority { priority count }
            byAssignee { assignee { name } count }
          }
        }
      }
    `,
    { project: projectId },
  );
  t.diagnostic(`queries for the summary: ${statements.length}`);
  assert.equal(res.data.project.taskSummary.total, 60);
  // Caller + memberships, the project, the counts, the statuses, the assignees' names.
  assert.equal(statements.length, 5);
});
