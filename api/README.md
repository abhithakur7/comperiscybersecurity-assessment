# Task 2.1: Task Board GraphQL API

A Node.js GraphQL API (GraphQL Yoga 6, graphql 17) over the Part 1 Postgres schema with migration 0001 applied. It is read-only:
- task lists with filters and cursor pagination;
- a summary query;
- authorization by organization membership.

## Run it

From the repo root (needs Docker and Node ≥ 22.18; Node runs the TypeScript directly, with no build step):

```sh
pnpm install
cp .env.example .env
pnpm db:up && pnpm db:migrate   # or pnpm db:reset on an existing database
pnpm db:seed                    # prints the users' ids
pnpm api:dev                    # http://localhost:4000/graphql (GraphiQL in a browser)
```

Login is a dev-only stub: send the caller's user id in an `x-user-id` header. The seeded users are:

| Header value | User | Organizations |
|---|---|---|
| `01970000-0000-7000-8000-00000000000a` | Ada | Acme (owner), Globex (member) |
| `01970000-0000-7000-8000-00000000000b` | Ben | Acme (member) |
| `01970000-0000-7000-8000-00000000000c` | Chen | Globex (owner) |

```sh
curl -s localhost:4000/graphql -H 'content-type: application/json' \
  -H 'x-user-id: 01970000-0000-7000-8000-00000000000a' \
  -d '{"query":"{ viewer { memberships { organization { name projects { id name } } } } }"}'
```

Then, with a project id from that answer:

```graphql
query Board($project: ID!) {
  project(id: $project) {
    taskSummary { total overdue byStatus { status { name } count } byPriority { priority count } byAssignee { assignee { name } count } }
    tasks(first: 20, filter: { overdue: true, priorities: [HIGH, URGENT] }) {
      edges { node { title dueDate isOverdue status { name } assignee { name } labels { name } } }
      pageInfo { hasNextPage endCursor }
    }
  }
}
```

## Where the logic is

| File | What it does |
|---|---|
| [`schema.graphql`](schema.graphql) | The type definitions: a read-only slice of `part1/schema.graphql` plus `TaskSummary`. |
| [`src/resolvers.ts`](src/resolvers.ts) | The resolver map. Authorization at each entry point: `project` and `task` return null outside the caller's organizations. R2 is in `User.assignedTasks`. Also the `Date`/`DateTime` scalars and the enum mappings. |
| [`src/tasks.ts`](src/tasks.ts) | Every task query. Covers the organization scope, `TaskFilter` to SQL, the overdue rule (in SQL), keyset pagination with opaque cursors, and the summary: one `GROUPING SETS` query. |
| [`src/loaders.ts`](src/loaders.ts) | The request-scoped DataLoaders: users, organizations, projects, statuses, labels per task, and memberships filtered for R2. |
| [`src/context.ts`](src/context.ts) | The login stub: `x-user-id` to the caller, plus their memberships in one query. Also the error helpers. |
| [`src/app.ts`](src/app.ts), [`src/server.ts`](src/server.ts) | Yoga setup with masked errors, and the HTTP server. |

## Tests

`pnpm test:api` (needs `pnpm db:up`). Each test file creates a throwaway database, applies every migration, and drops it at the end.

| File | Proves |
|---|---|
| [`test/authorization.test.ts`](test/authorization.test.ts) | Users see only their organizations' tasks. Covers R2 as `docs/migration-0001.md` §3 sets it out, plus four other cases: another organization's project or task returns null; a forged cursor; soft-deleted tasks; requests with a missing or unknown user. |
| [`test/tasks.test.ts`](test/tasks.test.ts) | Each filter and combinations of them; walking every page with no gaps or repeats; argument validation; overdue in two timezones and without a settings row; summary counts match the list for the same filter. |
| [`test/batching.test.ts`](test/batching.test.ts) | The query count for the critique's N1 example: a board page with status, assignee, creator, labels and `isOverdue`. |

Measured query counts, as SQL statements sent per request:

| Request | Batched | Loaders off (`maxBatchSize: 1`, no cache) |
|---|---|---|
| Board page, 5 tasks | 5 | 22 |
| Board page, 50 tasks | 5 | 195 |
| Summary | 5 | 10 |

The tests were checked against deliberately broken code, one break at a time:
- Without the organization condition in the task scope, 4 authorization tests fail.
- Without R2's filter on memberships, the memberships test fails.
- With the loaders off, both batching tests fail.

## Design decisions

**Server: GraphQL Yoga.** Apollo Server 5 requires graphql `^16.11`, and this repo is on graphql 17.1.0. Yoga 6 supports 17; it was installed and run on 17.1.0 before any API code was written.

**Batching from day one.** Each request gets its own DataLoaders, so a page's assignees, creators, projects and labels load in one query per kind, not one per task. Status and `isOverdue` come with the page query itself. A 50-task board page asking for status, assignee, creator, labels and `isOverdue` takes 5 SQL queries, the same as a 5-task page. With the loaders turned off, the same 50-task page takes 195.

**Tenant isolation without row-level security.** The database has no row-level security, so the API enforces it. Every task query (a list, a single task or the summary) carries the caller's organizations in its SQL. A project or task in another organization comes back as null, and lists leave such tasks out.

**One filter for the list and the summary.** `taskSummary` takes the same `TaskFilter` as `tasks` and builds its SQL from the same code, so its counts cover exactly the tasks the list returns. The tests check this for several filters.

**Pagination.** The cursor is the last task's id, opaque to the client, and `first` is capped at 100. Pages go forward only.

**No mutations.** For Task 2.1 the brief asks only for queries: filtering, pagination, a summary and authorization.

## Known limits

- **No mutations.** R1, the S2 role rule, is documented only (`docs/ASSUMPTIONS.md` #9).
- **Sorting:** task lists are in `id` (creation) order only.
- **Nested connections:** a connection nested under a list runs one query per parent (critique N2). Examples are `Project.tasks` under `Organization.projects`, or `assignedTasks` under each task's assignee.
- **No query limits:** there is no depth or cost limit (critique S4). Only `first` is capped, at 100.
- **Login:** the stub trusts the header; it is for development only.
