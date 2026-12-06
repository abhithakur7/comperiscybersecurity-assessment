# Task 2.1: Task Board GraphQL API

A Node.js GraphQL API (GraphQL Yoga 6, graphql 17) over the Part 1 Postgres schema with migration 0001 applied (and, for login, 0002). It serves:
- task lists with filters and cursor pagination;
- a summary query;
- authorization by organization membership;
- beyond the brief, Part 1's task mutations ([section](#beyond-the-brief-task-mutations));
- beyond the brief, login with email and password ([last section](#beyond-the-brief-login)).

## Run it

From the repo root (needs Docker and Node ≥ 22.18; Node runs the TypeScript directly, with no build step):

```sh
pnpm install
cp .env.example .env
pnpm db:up && pnpm db:migrate   # or pnpm db:reset on an existing database
pnpm db:seed                    # prints the users' emails
pnpm api:dev                    # http://localhost:4000/graphql (GraphiQL in a browser)
```

Every request needs a session: log in first. Each seeded user has the dev password **`taskboard-dev`**:

| Email | User | Organizations |
|---|---|---|
| `ada@example.test` | Ada | Acme (owner), Globex (member) |
| `ben@example.test` | Ben | Acme (member) |
| `chen@example.test` | Chen | Globex (owner) |
| `dana@example.test` | Dana | Acme (admin) |
| `eli@example.test` | Eli | Acme (viewer: can read, can't change tasks or be assigned one) |
| `fay@example.test` | Fay | Globex (member) |

```sh
curl -s -c cookies.txt localhost:4000/auth/login -H 'content-type: application/json' \
  -d '{"email":"ada@example.test","password":"taskboard-dev"}'
curl -s -b cookies.txt localhost:4000/graphql -H 'content-type: application/json' \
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

To run it in GraphiQL, log in on the board (`pnpm web:dev`) in the same browser first: GraphiQL on port 4000 then gets the same cookie, because cookies don't depend on the port.

## Where the logic is

| File | What it does |
|---|---|
| [`schema.graphql`](schema.graphql) | The type definitions: a slice of `part1/schema.graphql`, plus `TaskSummary` and, beyond the brief, Part 1's task mutations. |
| [`src/resolvers.ts`](src/resolvers.ts) | The resolver map. Authorization at each entry point: `project` and `task` return null outside the caller's organizations. R2 is in `User.assignedTasks`. Also the `Date`/`DateTime` scalars and the enum mappings. |
| [`src/tasks.ts`](src/tasks.ts) | Every task query. Covers the organization scope, `TaskFilter` to SQL, the overdue rule (in SQL), keyset pagination with opaque cursors, and the summary: one `GROUPING SETS` query. |
| [`src/loaders.ts`](src/loaders.ts) | The request-scoped DataLoaders: users, organizations, projects, statuses, labels per task, and memberships filtered for R2. |
| [`src/mutations.ts`](src/mutations.ts) | Beyond the brief: the task mutations, each in one transaction (see the last section). |
| [`src/context.ts`](src/context.ts) | The caller: the session cookie to the user, plus their memberships, in one query. Also the error helpers and `requireRole`. |
| [`src/auth.ts`](src/auth.ts) | Beyond the brief: `/auth/login` and `/auth/logout`, and the session cookie (see the last section). |
| [`src/app.ts`](src/app.ts), [`src/server.ts`](src/server.ts) | Yoga setup with masked errors, CORS off and the CSRF plugin, and the HTTP server. |

## Tests

`pnpm test:api` (needs `pnpm db:up`). Each test file creates a throwaway database, applies every migration, and drops it at the end. Requests carry real session cookies: the test helper writes the session rows with SQL, so the app has no test-only way in.

| File | Proves |
|---|---|
| [`test/authorization.test.ts`](test/authorization.test.ts) | Users see only their organizations' tasks. Covers R2 as `docs/migration-0001.md` §3 sets it out, plus five other cases: another organization's project or task returns null; a forged cursor; soft-deleted tasks; a user in no organization sees nothing; requests without a live session (no cookie, a malformed, unknown or expired one, or only the old `x-user-id` header). |
| [`test/tasks.test.ts`](test/tasks.test.ts) | Each filter and combinations of them; walking every page with no gaps or repeats; argument validation; overdue in two timezones and without a settings row; summary counts match the list for the same filter. |
| [`test/batching.test.ts`](test/batching.test.ts) | The query count for the critique's N1 example: a board page with status, assignee, creator, labels and `isOverdue`. |
| [`test/mutations.test.ts`](test/mutations.test.ts) | Beyond the brief. Each task mutation works for its roles and writes its activity rows. A viewer is refused (`FORBIDDEN`), another organization gets `NOT_FOUND`, and a refused mutation writes nothing. Also wrong ids, a viewer as assignee, an assignee since demoted to viewer re-sent unchanged, a move with its counts, a no-op update (also with ids in uppercase), two label changes in one request each answering with its own labels, and a failed activity write undoing the change. |
| [`test/auth.test.ts`](test/auth.test.ts) | Beyond the brief. Login sets the cookie with its attributes and a 7-day session stored as a hash; the email's case doesn't matter; three kinds of failed login get the same answer; `/auth` takes only a JSON POST; logout ends the session; a new login replaces the old session and drops expired ones; salted hashes; a stored hash whose key isn't 32 bytes matches no password; form, multipart and `text/plain` mutations refused (CSRF); no CORS for other origins. |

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
- In the mutations: without the role check, 4 tests fail; without the organization condition, 4 fail; without the transaction, 1 fails; without the viewer-assignee check, 1 fails.
- In login, 1 test fails for each of these:
  - no expiry condition;
  - no CSRF plugin;
  - Yoga's default CORS;
  - a different error for an unknown email;
  - `/auth` accepting any content type;
  - logout keeping the session row.

## Design decisions

**Server: GraphQL Yoga.** Apollo Server 5 requires graphql `^16.11`, and this repo is on graphql 17.1.0. Yoga 6 supports 17; it was installed and run on 17.1.0 before any API code was written.

**Batching from day one.** Each request gets its own DataLoaders, so a page's assignees, creators, projects and labels load in one query per kind, not one per task. Status and `isOverdue` come with the page query itself. A 50-task board page asking for status, assignee, creator, labels and `isOverdue` takes 5 SQL queries, the same as a 5-task page. With the loaders turned off, the same 50-task page takes 195.

**Tenant isolation without row-level security.** The database has no row-level security, so the API enforces it. Every task query (a list, a single task or the summary) carries the caller's organizations in its SQL. A project or task in another organization comes back as null, and lists leave such tasks out.

**One filter for the list and the summary.** `taskSummary` takes the same `TaskFilter` as `tasks` and builds its SQL from the same code, so its counts cover exactly the tasks the list returns. The tests check this for several filters.

**Pagination.** The cursor is the last task's id, opaque to the client, and `first` is capped at 100. Pages go forward only.

## Known limits

- **No member mutations.** R1, the S2 role rule, is documented only (`docs/ASSUMPTIONS.md` #9).
- **Sorting:** task lists are in `id` (creation) order only.
- **Nested connections:** a connection nested under a list runs one query per parent (critique N2). Examples are `Project.tasks` under `Organization.projects`, or `assignedTasks` under each task's assignee.
- **No query limits:** there is no depth or cost limit (critique S4). Only `first` is capped, at 100.
- **No rate limit or lockout on login.** Each attempt costs one scrypt hash: 128 MiB of memory and about a quarter of a second on one of libuv's 4 threads (`maxmem` is set to 256 MiB; Node's 32 MiB default refuses these parameters). A flood of attempts can therefore take up to 512 MiB at once, and it delays real logins, which queue behind it. It also leaves passwords open to guessing at that pace.
- **No sign-up, password reset or "log out everywhere".** Users and passwords come from the seed.
- **Expired sessions stay in the table** until their user logs in again. They are never accepted, but nothing sweeps them.

## Beyond the brief: task mutations

Added before Part 3, with approval (`docs/ASSUMPTIONS.md` #11): the four task mutations of `part1/schema.graphql`, with its inputs and roles.

| Mutation | Who | Writes |
|---|---|---|
| `createTask(input)` | MEMBER and up | The task, its labels, and a `CREATED` activity row. |
| `updateTask(id, input)` | MEMBER and up | The fields that change, and one `UPDATED` row per field. |
| `deleteTask(id)` | MEMBER and up | `deletedAt` and `deletedBy` (a soft delete), and a `DELETED` row. |
| `restoreTask(id)` | ADMIN and up | Clears them, and a `RESTORED` row. |

- **Moving a card** to another column is `updateTask` with only `statusId`: Part 1 has no `moveTask`.
- **One transaction each.** A mutation locks the task (`FOR UPDATE`) inside the caller's organizations, checks the role, checks every id in the input, then writes the change and its `task_activities` rows. A refused or failed mutation writes neither.
- **Errors**, in `extensions.code`:
  - `NOT_FOUND`: a task or project in another organization, with the same message as a missing id.
  - `FORBIDDEN`: a role below the mutation's.
  - `BAD_USER_INPUT`: a status of another project, an assignee who isn't a member or is a viewer, another organization's label, or an empty title.
- **Defaults**, from Part 1: a new task goes into the project's first column, with the organization's default priority.

```graphql
mutation Move($id: ID!, $status: ID!) {
  updateTask(id: $id, input: { statusId: $status }) { id status { name } isOverdue }
}
```

## Beyond the brief: login

Added before Part 3, with approval (`docs/ASSUMPTIONS.md` #13). It replaces the `x-user-id` stub: the API no longer reads that header.

| Route | Does |
|---|---|
| `POST /auth/login` | Takes JSON `{ email, password }`. Answers 204 with a new session cookie, or 401 `{"error":"Wrong email or password."}`. |
| `POST /auth/logout` | Deletes the session and clears the cookie. 204, logged in or not. |

- **Routes, not mutations.** GraphQL still refuses any request without a session before a resolver runs, as it did with the stub.
- **Passwords:** scrypt with OWASP's parameters (N=2^17, r=8, p=1), in [`db/password.ts`](../db/password.ts). Each hash keeps its parameters, so the cost can be raised later.
- **One answer for every failed login.** A wrong password, an unknown email and a user without a password get the same status and body. An unknown email is checked against a dummy hash, so it takes as long (about 240 ms each in the tests).
- **Sessions** are rows in `sessions` (migration 0002) and last 7 days from login. The cookie holds a random 32-byte token, and the row's id is its SHA-256, so the table can't be turned back into cookies. The lookup joins the query that already loads the caller's memberships, so the batching test still counts 5 queries.
- **The cookie:** `taskboard_session=…; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800`, plus `Secure` when `NODE_ENV=production`. It is named for the app because a browser sends a host's cookies to every port on it: a plain `session` from another app on `localhost` would overwrite it.
- **CSRF and CORS, in three layers:**
  1. `SameSite=Strict`: requests started by other sites carry no cookie.
  2. `cors: false`: no other origin may read answers or pass a preflight. Yoga's default echoes any origin with credentials.
  3. `@graphql-yoga/plugin-csrf-prevention`: refuses form, multipart and `text/plain` GraphQL requests, which a page can send without a preflight. Every `localhost` port counts as the same site, so `SameSite` can't stop those. `/auth` takes only JSON, for the same reason.
