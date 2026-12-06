# Task 1.3: AI critique of schema v1

This is deliverable 1 of Task 1.3, the AI critique output. Claude (Opus 5.5) wrote it in Claude Code, and the prompt is in the session transcript. The written analysis (deliverable 2) is a separate document.

## 1. Scope and method

**Reviewed:** schema v1 as frozen in commit `d1bf5a0`:

- `db/schema.ts`, the Drizzle model
- `db/migrations/0000_v1_schema.sql`, the SQL that drizzle-kit generates from it
- `part1/schema.graphql`, the GraphQL API

`docs/TECHNICAL.md` (Task 1.2) and `docs/ASSUMPTIONS.md` were read as context. No v1 file was changed.

**No resolvers exist in v1.** The N+1 and authorization findings are therefore about the resolver work that the GraphQL contract requires, not about code that has been written.

**Test bed.** Several findings were checked on PostgreSQL 18.7 in a throwaway Docker container, with `0000_v1_schema.sql` applied unchanged. The seed data:

- 500 organizations with 10 members each, 10 projects per organization and 5 statuses per project (one per category).
- 200 tasks per project, except one project with 200,000. That gives 1,199,800 tasks in total.
- 65% of tasks are completed and 7% canceled, with past due dates, as real finished work has. 2% are soft-deleted.
- 2 activity rows per task, 2,399,600 in total.

Every write ran in a transaction that was rolled back, and the container was then discarded. Timings were taken with a warm cache on a laptop, so read them as relative. Rows read and buffers touched per row returned are the more reliable numbers. The checks are listed in the Appendix, and the scripts and their raw output are in `docs/critique/probes/`.

**Labels used on every finding:**

| Label | Meaning |
|---|---|
| **High / Medium / Low** | High: a cross-tenant or privilege risk, or a hot path that stops scaling at 100x. Medium: wrong results or degraded behaviour in realistic cases. Low: hygiene, or an edge case. No finding reached Critical, defined as a cross-tenant leak or data loss reachable through the v1 contract as written. |
| **Verified (ran)** | Reproduced on the test bed. |
| **Verified (read)** | Follows directly from the cited line or constraint; nothing needed running. |
| **Suspected** | Depends on resolver code that doesn't exist yet, on concurrency that wasn't reproduced, or on extrapolating beyond the test data. |
| **Trade-off** | v1 made this choice knowingly and documented it; the location is cited. |

## 2. Baseline for "100x"

The brief gives no current data volume for Part 1. The only real figures are in Part 3: 500+ organizations and projects of 2,000+ tasks. The baseline below uses those figures and labels everything else as assumed. It is also recorded in `docs/ASSUMPTIONS.md`.

| | Baseline | 100x | Source |
|---|---|---|---|
| Organizations | 500 | 50,000 | Brief (Part 3) |
| Members per organization | 20 | 20 | Assumed |
| Projects | 5,000 (10 per org) | 500,000 | Assumed |
| Tasks | 1.5M (300 per project on average) | 150M | Assumed |
| Largest project | 2,000 tasks | 200,000 tasks | Brief (Part 3); 100x assumed |
| Finished tasks of a long-tenured user | ~130 | ~13,000 | Assumed |
| Activity rows | 15M (10 per task) | 1.5B | Assumed |
| Comments | 3M (2 per task) | 300M | Assumed |

"100x" can grow in two directions, and they stress different parts of the schema:

- **Breadth:** many more tenants, each the same size. This stresses whole-table work: sequential scans, foreign-key checks, index size, vacuum and migrations.
- **Depth:** the largest tenants grow, and finished work keeps piling up, because nothing ever leaves `tasks` or `task_activities`. This stresses per-request paths: board columns, counts and "my overdue tasks".

The test data sits at about the baseline for breadth (1.2M tasks). For depth it is at 100x, with one 200,000-task project and one user with 13,426 finished tasks. So per-project and per-user costs below are measured at 100x. Whole-table costs are measured at the baseline and extrapolated linearly (×125 for `tasks`, ×625 for `task_activities`), and those extrapolations are marked Suspected.

## 3. Findings ranked by severity

| # | Sev. | Area | Finding | Status | Trade-off? |
|---|---|---|---|---|---|
| P1 | High | Scalability | Routine admin actions (delete a status, delete an organization) scan the whole `tasks` or `task_activities` table, across every tenant | Verified (ran) | No |
| S1 | High | Security | `User.assignedTasks` exists on every `User`, and the documented query for it has no check on the caller, so reusing it leaks tasks across tenants | Verified (read); leak Suspected | No |
| S2 | High | Security | The role rules as written let an ADMIN demote or remove an OWNER, and the database allows zero owners | Verified (read + ran) | No |
| P2 | High | Scalability | Paging a board column either walks the primary key across all tenants (270 ms for the last page at 1.2M tasks) or sorts the whole column | Verified (ran) | Partly (TECHNICAL §3) |
| N1 | High | N+1 | Each task in a page needs its status, assignee, creator, labels and `isOverdue` loaded separately: about 300 queries per 50-task page without batching | Verified (read); count Suspected | No |
| S3 | High | Security | No row-level security, so read isolation depends on every resolver remembering an organization check | Verified (ran) | Yes (TECHNICAL §4) |
| P3 | High | Scalability | "My overdue tasks" reads the user's entire finished-task history before reaching open work: 13,017 index entries for 50 rows | Verified (ran) | Yes (ASSUMPTIONS, "Overdue") |
| N2 | Medium | N+1 | Paginated fields nested under lists (`Task.comments`, `Task.activity`, `Project.tasks` under `Organization.projects`) can't be batched by id | Verified (read) | No |
| S4 | Medium | Security | No cap on `first`, five unpaginated lists, a cyclic graph and no depth or cost limit: any VIEWER can load the shared database | Verified (read); impact Suspected | No |
| N3 | Medium | N+1 | Fields that depend on who is asking (membership checks, `User.email`, `User.memberships`) add a lookup per object | Verified (read) | No |
| N5 | Medium | N+1 | No count or summary field, so a client can only count tasks by fetching them all (the Part 3 failure mode) | Verified (read) | No |
| C1 | Medium | Consistency | Changing a status's category reclassifies every task in it with no history: overdue went from 16,452 to 143,969, with 0 activity rows written | Verified (ran) | No |
| C2 | Medium | Consistency | `organization_settings` is unchecked: a missing row hides tasks, an invalid timezone breaks every member's overdue query, and `default_statuses` defaults to `[]` | Verified (ran) | No |
| S5 | Medium | Security | `@requiresRole` can't express most of the schema's rules (author-only, `includeDeleted`, email visibility, which organization to check) | Verified (read) | No |
| C3 | Medium | Consistency | Activity history isn't append-only in the database, is written only by the API, stores raw ids, and has no defined rows for bulk changes | Verified (ran + read) | Partly (schema.ts:336–341) |
| C4 | Medium | Consistency | "At least one OWNER" is enforced only in the API: concurrent demotions can leave zero owners | Verified (ran: DB allows it); race Suspected | No |
| P4 | Medium | Scalability | Board counts are computed on every load, O(tasks in the project): 196,078 rows and 35 ms per header | Verified (ran) | Yes (TECHNICAL §3) |
| P5 | Medium | Scalability | The two biggest tables have no partitioning or retention plan, and `task_activities` reaches ~370 GB at 100x | Suspected (extrapolated) | Partly (TECHNICAL §5) |
| N4 | Low | N+1 | Activity old and new values are raw ids in `JSON`, so showing history needs extra lookups from the client | Verified (read) | No |
| C5 | Low | Consistency | Concurrent task edits are last-write-wins, with no version check | Suspected | No |
| C6 | Low | Consistency | Archived projects accept writes; status positions can repeat; explicit nulls on required fields; `updated_at` is set only by the ORM | Verified (ran + read) | Partly (TECHNICAL §2) |
| S6 | Low | Security | Soft-deleted tasks can be fetched by id with no rule stated; deleted comment text is kept | Verified (read) | Partly (ASSUMPTIONS #7) |
| S7 | Low | Security | References to users aren't scoped to the organization: a non-member can be an author or creator, and users can never be deleted | Verified (ran + read) | No |
| S8 | Low | Security | UUIDv7 ids reveal when each object was created | Verified (read) | No |

The missing indexes and denormalization opportunities are in §8. Each one is tied to the finding it fixes and has that finding's severity.

## 4. N+1 query risks in the GraphQL resolvers

### N1 (High): per-task object fields on every connection page

`Task` (`schema.graphql:225–247`) exposes `status`, `assignee`, `creator`, `project`, `organization`, `labels`, `deletedBy` and `isOverdue` as fields to resolve. Each is a separate lookup for each task unless it is batched. `isOverdue` (`:237`) is the costliest. It needs the status category, from `project_statuses`, and the organization's timezone, from `organization_settings`. In `User.assignedTasks` (`:145–151`) a page spans several organizations, so the timezones differ from row to row.

A board column of 50 tasks that asks for status, assignee, creator, labels and `isOverdue` costs 1 + 50 × (1 + 1 + 1 + 1 + 2), or about 300 queries, with naive resolvers. The per-object membership checks in N3 come on top. Request-scoped DataLoaders keyed by id bring this to about 6 queries.

- **Status:** Verified (read) that these are resolved fields backed by foreign-key ids. The query count is an estimate, so Suspected.
- **Fix direction:** per-request DataLoaders for users, statuses, projects, settings and labels-by-task. Compute `isOverdue` in the page's SQL rather than per row.

### N2 (Medium): paginated fields nested under lists can't be batched by id

`Task.comments(first:)` (`:239`), `Task.activity(first:)` (`:241`), `Project.tasks(first:)` (`:200–205`) and `User.assignedTasks(first:)` (`:145`) are all connections that sit under list parents. "The first 20 per parent" can't be expressed as `WHERE task_id IN (...)`. It needs `LATERAL` or `row_number() OVER (PARTITION BY ...)`. The worst case is `Organization.projects` (`:163`), which isn't paginated, with `tasks(first: 20)` under each project. At 100x breadth an organization with 1,000 projects means 1,000 connection queries.

- **Status:** Verified (read).
- **Fix direction:** batch loaders that use `LATERAL` or window functions. The existing indexes `(task_id, created_at)` on comments and activity already fit those per-parent queries.

### N3 (Medium): fields that depend on who is asking

- **Membership checks.** The documented check is one query per organization and caller (TECHNICAL §4). If it runs for every object, every page gets another N+1. It needs a per-request cache.
- **`User.email`.** The field (`:135–136`) is shown only to the user and to admins of an organization they share. Each user resolved means "do the caller and this user share an organization where the caller is ADMIN?", for every row of `Organization.members`.
- **`User.memberships`.** The field (`:138–139`) returns "organizations the viewer shares with this user", which is an intersection query for each user.

**Status:** Verified (read).

### N4 (Low): history values the client has to resolve itself

`TaskActivity.oldValue` and `TaskActivity.newValue` are `JSON` (`:269–270`), and the documented write stores raw ids (`to_jsonb(old_status)`, TECHNICAL §2). GraphQL can't follow an id inside a `JSON` value, so showing "moved from In Progress to Done" takes more round trips. Once the status is deleted or renamed, the history can't be shown correctly at all (see C3).

**Status:** Verified (read).

### N5 (Medium): no aggregate fields

`TaskConnection` (`:93–96`) has no `totalCount`, and v1 has no summary query. The only way for a client to get board counts or overdue totals is to page through every task. That is the failure mode in the Part 3 scenario. Part 2 is due to add a summary query, but the v1 contract doesn't have one.

**Status:** Verified (read).

## 5. Data consistency challenges

**On counters.** v1 stores no denormalized counters, so counts can't drift (a trade-off, TECHNICAL §3 "Counts are computed, not stored"). The cost moves to reads instead (P4). If counters are added later (I6), every path that changes `project_id`, `status_id` or `deleted_at` has to maintain them. Those paths are create, move, delete, restore and the bulk move in `deleteStatus`. A single counter row per column also becomes a hot row when many tasks move at once.

### C1 (Medium): status meaning can change with no history on any task

Whether a task is done is decided by joining its status's category (ASSUMPTIONS, "Overdue"). `updateStatus(input: { category })` (`schema.graphql:321–325, 406`) can change that category, and every task in the status is reclassified at once. Only task mutations are documented as writing activity (`:417`), so no history rows result.

- **Measured:** changing the 200,000-task project's "Done" status from `completed` to `started` raised that project's overdue count from 16,452 to 143,969. Organization 1's activity rows stayed at 403,600 before and after.
- **`deleteStatus` (`:409–410`)** moves every task, including soft-deleted ones, in one statement. The contract doesn't say whether each moved task gets an activity row. At 100x depth that is 127,000 rows updated, and maybe 127,000 activity rows, in one transaction.
- **No completion timestamp.** "Done this week" or cycle time has to be rebuilt from the activity JSON, whose status ids change meaning with renames and category changes.
- **No "completed" column guaranteed.** `deleteStatus` can remove a project's only `completed` status, after which no task there can ever stop being overdue.
- **No transition rules** (any status to any status). The brief doesn't ask for workflow rules, so this is a note, not a defect.

**Status:** Verified (ran) for the reclassification; Verified (read) for the rest.

### C2 (Medium): `organization_settings` is optional and unvalidated

- **A missing row hides tasks.** Nothing creates the 1:1 row or requires it (`schema.ts:105–125`). In a test, an organization without a settings row had an overdue task that the documented overdue query (TECHNICAL §2, an inner join) returned 0 rows for. `Organization.settings` is non-null (`schema.graphql:161`), so the resolver would throw instead.
- **An invalid timezone breaks every member's query.** `timezone` is free text (`schema.ts:112`). `Mars/Olympus_Mons` was accepted, and then user 1's overdue query across *all* their organizations failed with `time zone "Mars/Olympus_Mons" not recognized`. One organization's bad setting breaks that view for anyone with a task in it.
- **`default_statuses` isn't validated, and defaults to `'[]'::jsonb`** (`schema.ts:116`, migration line 26). `{"not": "an array"}` and a template with `category: "bogus"` were both accepted. With the default, a new project gets no statuses. `createTask` would then have no first status to default to (`schema.graphql:342–343`), and `status_id` is `NOT NULL`.

**Status:** Verified (ran).

### C3 (Medium): activity history integrity

- **Written only by the API** "in the same transaction" (`schema.ts:337–338`). Raw SQL fixes, backfills and future workers skip it without any error. No trigger backs it.
- **Not append-only in the database.** `UPDATE` and `DELETE` on `task_activities` both succeeded (2 rows rewritten, 2 deleted, rolled back). No trigger or revoked privilege enforces "append-only".
- **Raw ids instead of snapshots.** `deleteLabel` hard-deletes (`schema.graphql:415`) and the delete cascades through `task_labels` (`schema.ts:302–306`). Labels disappear from tasks with no history, and older activity rows keep ids that no longer resolve.
- **No `CHECK` ties `field` to `action`**, for example "`field` is required exactly when `action = 'updated'`" (`schema.ts:352–356`).
- **Bulk changes have no defined history rows:** the unassignment in `removeMember`, the move in `deleteStatus`, and the label cascade.

**Status:** Verified (ran) for append-only; Verified (read) for the rest. *Trade-off, partly:* keeping history out of cascades is documented (`schema.ts:336–341`). Enforcing append-only is not.

### C4 (Medium): the owner invariant lives only in the API

"The last OWNER cannot be demoted or removed" (`schema.graphql:393–396`) has no database backing. Demoting organization 2's only owner left `owners_left = 0`. Under READ COMMITTED, two concurrent requests that each demote a different one of two owners would both see "another owner remains", and both commit. That race is a classic write skew.

**Status:** Verified (ran) that the database allows zero owners. The race itself is Suspected (not reproduced).

### C5 (Low): lost updates

`updateTask` (`:352–360, 419`) takes no version or expected `updatedAt`. Two people editing the same field: the last write wins, and the first editor isn't told. The partial-input design means only edits to the same field collide, and the documented `FOR UPDATE` CTE (TECHNICAL §2) still records both writes in history.

**Status:** Suspected.

### C6 (Low): smaller gaps

| Gap | Evidence | Status |
|---|---|---|
| Archived projects still accept new tasks | Test K: insert succeeded; `archived_at` has no constraint (`schema.ts:165`) | Verified (ran) |
| Two statuses can share a `position`, so the board's column order is undefined | Test H; no unique `(project_id, position)` (`schema.ts:186`) | Verified (ran) |
| `UpdateTaskInput` says "an explicit null clears a nullable field", but `statusId`, `title` and `priority` are nullable in the input and `NOT NULL` in SQL | `schema.graphql:351–360` against `schema.ts:233, 239, 241` | Verified (read) |
| Raw SQL leaves `updated_at` unchanged, so ordering and cursors on `UPDATED_AT` go stale. It is also a moving key for keyset paging | Test N; `schema.ts:69–73` | Verified (ran). *Trade-off:* TECHNICAL §2 |

## 6. Scalability bottlenecks at 100x

### P1 (High): admin actions that scan the whole table across tenants

Partial indexes can't serve foreign-key checks, or statements that must include soft-deleted rows.

- **`tasks_status_fk`** (migration line 144) is `NO ACTION` on `(project_id, status_id)`. The only index on those columns, `tasks_project_status_idx` (line 153), is partial (`WHERE deleted_at IS NULL`). Postgres's foreign-key check has no `deleted_at` predicate, so it can't use that index and scans all of `tasks`. The move step in `deleteStatus` has to include soft-deleted tasks (`schema.graphql:409`), so it does the same.
- **`task_activities.organization_id`** has `ON DELETE CASCADE` (line 134) but no index that starts with `organization_id`.
- **`tasks_assignee_fk`** (line 145): the assignee index is partial too, so removing a member scans every task in the organization.

| Operation (test) | Measured on 1.2M tasks / 2.4M activity rows | With a full index (rolled back) | 100x (linear, Suspected) |
|---|---|---|---|
| Delete an unused status: `tasks_status_fk` check (D) | 53 ms, sequential scan of `tasks` | 0.17 ms with `(project_id, status_id)` | ~6.6 s |
| `deleteStatus` move step (D3) | Plan: sequential scan of `tasks` | — | Whole-table scan |
| Delete a 2,000-task organization (E) | 2.5 s in total: 2.39 s is 50 `tasks_status_fk` checks (one per status), 91 ms is the `task_activities` cascade scan | — | ~5 min + ~1 min, inside one transaction |
| Remove one member from the 200k-task organization (F) | Unassign read 201,800 rows to update 19,168 (151 ms); the FK check took 15 ms | — | Grows with organization size |

Each of these is something a tenant's admin can trigger, and it costs I/O across every tenant's rows.

- **Status:** Verified (ran) for the measurements; Suspected for the extrapolations.
- **Not a documented trade-off.** The partial indexes are deliberate (TECHNICAL §3), and the organization-deletion order is documented (`schema.ts:262–267`), but how they interact with foreign-key checks isn't.

### P2 (High): paging a board column

The documented column query (TECHNICAL §2) filters on `(project_id, status_id)` and sorts by `id`. No index covers that combination, so the planner has two choices, and both degrade:

- **Walk `tasks_pkey` and filter.** The first page of the 127,517-task Done column took 0.02 ms, because that project's ids happened to be at the start of the table. The last page took **270 ms and discarded 999,805 rows to return 16**: the walk carried on through every other tenant's tasks. UUIDv7 ids follow creation time, so in production one project's ids are spread among every tenant's. The cost of this path therefore grows with the whole table: about 34 s at 100x breadth (Suspected).
- **Read the partial index and sort the whole column.** TECHNICAL §3 accepts this "at board-column sizes". Ordering by `DUE_DATE` (one of the `TaskOrderField` values, `schema.graphql:65–70`) read all 19,775 rows of a column to return 50 (15 ms). At 100x depth a Done column of 127,000 rows is read and sorted for every page.

A hypothetical `(project_id, status_id, id) WHERE deleted_at IS NULL` index served the same last page in **0.05 ms, touching 6 buffers**.

- **Status:** Verified (ran).
- *Trade-off, partly:* TECHNICAL §3 acknowledges the sort. Neither the primary-key walk nor the sort orders other than `id` is covered.

### P3 (High): "my overdue tasks" reads the user's whole finished history

`tasks_assignee_due_idx (assignee_id, due_date) WHERE deleted_at IS NULL` (`schema.ts:277`) keeps finished tasks forever. Finished tasks have past due dates, so in due-date order they come *first*, and whether a task is closed is known only after the join to `project_statuses`.

- **Measured:** user 1 has 13,426 finished and 5,333 open tasks. The documented query (TECHNICAL §2, run as written) read **13,017 index entries** and ran 26,034 index lookups (settings plus status) to return 50 rows, touching 91,494 buffers in 26 ms. A typical user with 181 tasks took 0.9 ms.
- TECHNICAL §3 reports 76 entries read for 50 rows on its 100,000-task test. Once finished tasks have past due dates, the same query reads the user's whole history.
- **The cost grows with each user's lifetime count of finished tasks and never shrinks**, which is exactly the 100x depth case. It is also the brief's example query.

- **Status:** Verified (ran).
- **Trade-off:** ASSUMPTIONS ("Overdue", "decided by joining the status, not a stored copy ... at this scale the join is cheap"). The obvious fix (I5) stores an open/closed marker, which contradicts that assumption. Whether to change it is the author's decision.

### P4 (Medium): counts on every board load

The column-count query (TECHNICAL §2) aggregated **196,078 rows for one board header** in 35 ms and touched 21,014 buffers. It used a plain index scan with heap fetches because `count(t.id)` needs a column the index doesn't have. Using `count(t.status_id)` made it an index-only scan: 172 buffers and 26 ms. Either way the cost is linear in project size, and it runs on every board load. In the Part 3 design it also runs on every filter change.

- **Status:** Verified (ran).
- **Trade-off:** TECHNICAL §3, "Counts are computed, not stored".

### P5 (Medium): growth of the two largest tables

- **Measured sizes at 1.2M tasks.** `tasks` is 194 MB, and its four indexes total 152 MB. The largest of them is `tasks_org_id_key`, at 57 MB, which exists to be the target of the composite foreign keys. `task_activities` is 381 MB plus 211 MB of indexes, about 250 bytes per row.
- **Extrapolated to 100x** (linear, Suspected): `tasks` about 24 GB of table and 19 GB of indexes. `task_activities` at 10 rows per task (1.5B rows) about **370 GB**.
- **No partitioning or retention plan.** Every primary key is `id` alone, and a partitioned table's primary key must include the partition key. Partitioning by organization or by time later therefore means re-keying the largest tables.
- **Migrations.** The migrator runs all pending files in one transaction (TECHNICAL §5), so big-table changes already need steps outside `db:migrate`.
- **Write load.** Inserts into `task_activities_task_created_idx` land wherever the task's id falls, not at the end of the index, so writes are spread across the whole index (Suspected).

**Status:** Sizes Verified (ran); the rest Suspected. *Trade-off, partly:* the cost of the composite-key indexes buys the database-level tenant integrity in TECHNICAL §4, and the migration limits are documented in TECHNICAL §5.

## 7. Security concerns

### S1 (High): `User.assignedTasks` and the documented "no membership check" query

`assignedTasks` is a field on every `User` (`schema.graphql:140–151`), not just on `viewer`, so it is reachable as `task.assignee.assignedTasks` or `organization.members.user.assignedTasks`. Its description correctly limits it to "every project the caller can see". The documented query for it (TECHNICAL §2) filters only on `t.assignee_id = $1`, though, and says: *"The query needs no membership check: `tasks_assignee_fk` guarantees that the assignee is a member of the task's organization."*

That is true only when `$1` is the caller. If a resolver reuses the query for another user, someone in organization A who can see user X would get X's tasks in organization B. Nothing in the database would stop it (S3). `User.memberships` (`:138–139`) has the same shape.

- **Status:** Verified (read) that the field is exposed and the query lacks a caller predicate. The leak is Suspected, because no resolver exists yet.
- **Fix direction:** always restrict `t.organization_id` to the caller's organizations, or expose `assignedTasks` only on `viewer`. Correct the example in TECHNICAL §2.

### S2 (High): an ADMIN can demote or remove an OWNER

`updateMemberRole` and `removeMember` need only ADMIN (`schema.graphql:393–396`). The only stated limits are "only an OWNER can grant OWNER or ADMIN" and "the last OWNER cannot be demoted or removed". As written, an ADMIN can:

- demote any OWNER to VIEWER, since granting VIEWER is allowed;
- remove every OWNER except one;
- demote or remove every other ADMIN.

The database adds no guard (C4).

- **Status:** Verified (read) from the SDL; Verified (ran) that the database allows zero owners.
- **Fix direction:** a rule on the target's role as well as the caller's. For example, only an OWNER can change or remove an OWNER or ADMIN.

### S3 (High): read isolation depends entirely on resolver code

The test bed confirms `relrowsecurity = false` on all 11 tables and 0 policies. The composite foreign keys (TECHNICAL §4, Layer 1) stop bad *writes* only. All the documented read queries except the overdue one are keyed only by `task_id` or `project_id`, with no `organization_id` predicate (TECHNICAL §2: column counts, column page, task history). They are safe only if the resolver checked the parent's organization first. A single missing check in any resolver is a cross-tenant read. The risk grows with the number of resolvers and the people writing them, which is also what 100x looks like.

- **Status:** Verified (ran).
- **Trade-off:** TECHNICAL §4 ("v1 does not enable Postgres row-level security") and the 1.1 isolation decision.
- **Fix direction:** RLS policies keyed on a per-transaction setting (`SET LOCAL`), or a query layer that refuses to build a query without an organization scope.

### S4 (Medium): one query can be very expensive, and every tenant shares the database

- **No cap on `first`.** It defaults to 50 (`schema.graphql:149, 162, 203, 239, 241`) but has no stated maximum.
- **Five unpaginated lists:** `Organization.projects` (`:163`), `Organization.labels` (`:164`), `Project.statuses` (`:199`), `Task.labels` (`:238`) and `User.memberships` (`:139`).
- **A cyclic graph:** `Task.project.organization.projects.tasks…`, plus `Comment.task`, `TaskActivity.task` and `Task.assignee.assignedTasks`.
- **No depth or cost limits.** None are defined, and every tenant shares one database (TECHNICAL §4).

One nested query from a VIEWER can fan out across N1 and N2 and load the database for everyone.

**Status:** Verified (read); the impact is Suspected.

### S5 (Medium): `@requiresRole` can't express most of the rules

The directive is `on FIELD_DEFINITION` with a single `role` argument (`schema.graphql:14`), and all 22 uses are on mutations. It can't say *which* organization to check. That might be the `organizationId` argument, the project behind `input.projectId`, or the task behind `id`. Most rules exist only in descriptions and would be hand-written code:

| Rule | Where |
|---|---|
| Only the author can edit a comment | `:427–428` |
| The author or an ADMIN can delete a comment | `:429–430` |
| `includeDeleted` needs ADMIN. It is an input field, where a `FIELD_DEFINITION` directive can't be placed | `:292–293` |
| Who can see `User.email` | `:135–136` |
| `membersCanCreateProjects`; `createProject` requires only MEMBER | `:398–399` |
| The OWNER/ADMIN granting rules | `:391–395` |

Related policy note: `deleteTask` needs MEMBER but `restoreTask` needs ADMIN (`:420–423`). Any member can therefore hide any task in the organization, including other people's, and can't undo it.

**Status:** Verified (read).

### S6 (Low): soft-deleted content

`task(id:)` (`:384`) and the back-references `Comment.task` and `TaskActivity.task` return a `Task`, which may be deleted. Only *listing* deleted tasks is restricted (`includeDeleted`), so whether a VIEWER can open a deleted task by id is unspecified. A deleted comment keeps its text in the database (`task_comments.body` is `NOT NULL`, `schema.ts:320`; the API only shows null, `schema.graphql:253–254`). The same goes for old descriptions captured in activity `old_value`. "Delete" hides content but doesn't erase it.

- **Status:** Verified (read).
- *Trade-off, partly:* ASSUMPTIONS #7 makes soft delete deliberate for tasks; the rule for fetching by id isn't documented.

### S7 (Low): references to users aren't scoped to the organization

`creator_id`, `author_id`, `actor_id`, `deleted_by_id` and `created_by_id` reference `users(id)`, not `organization_members` (`schema.ts:161–163, 236–238, 246, 317–319, 351`). In test J, a comment by a user outside the organization and a task created by one were both accepted. If the API makes an attribution bug, an outsider's name and avatar appear in the tenant's data. All five references are `NO ACTION` and unindexed, so a user who has ever acted can't be deleted, and there is no anonymization path for privacy requests.

**Status:** Verified (ran + read).

### S8 (Low): UUIDv7 ids reveal creation times

The ids are `uuidv7()` (`schema.ts:65–66`) and are exposed as `ID!`. Anyone who sees an id can read off when that user, organization or task was created, to the millisecond. This is usually acceptable, but it is a deliberate disclosure.

**Status:** Verified (read).

## 8. Missing indexes and denormalization opportunities

Each item fixes a finding above and takes its severity from it. "Tested" means the index was built in a rolled-back transaction and the query re-run.

| # | Opportunity | Fixes | Evidence | Status |
|---|---|---|---|---|
| I1 | A full (non-partial) index on `tasks (project_id, status_id, id)` | P1, P2 | Tested separately: a full `(project_id, status_id)` index cut the status FK check from 53 ms to 0.17 ms, and a partial `(project_id, status_id, id)` index cut the last page from 270 ms to 0.05 ms. One full three-column index should serve both | Verified (ran) for each; the combined index Suspected |
| I2 | An index on `task_activities (organization_id)`, or removing the separate organization cascade and purging through tasks in batches | P1 | Test E2: sequential scan | Problem Verified (ran); fix not tested |
| I3 | A full index on `tasks (organization_id, assignee_id)` | P1 (member removal) | Test F: 201,800 rows read to update 19,168 | Problem Verified (ran); fix not tested |
| I4 | Indexes for each sort order per column, such as `(project_id, status_id, due_date, id)`, or fewer `TaskOrderField` values | P2 | Test B3: 19,775 rows sorted for 50 | Problem Verified (ran) |
| I5 | An open/closed marker on `tasks` (for example `completed_at`), kept up to date on status and category changes, with a partial index `(assignee_id, due_date) WHERE deleted_at IS NULL AND completed_at IS NULL AND due_date IS NOT NULL` | P3, C1 | Test A1 | Problem Verified (ran); fix Suspected. **Conflicts with ASSUMPTIONS "Overdue"**, and C1 shows the maintenance cost (a category change rewrites every task in the status) |
| I6 | Counters per `(project_id, status_id)`, or at least `count(status_id)` so the count is index-only | P4, N5 | Test C2: 21,014 → 172 buffers | Verified (ran) for the query change. Counters are a *trade-off* against TECHNICAL §3; see the counter note in §5 |
| I7 | A rank column for manual order within a column (for example fractional indexing) | Part 3's drag-and-drop | v1 has nowhere to store manual order (`schema.ts:227–285`) | Verified (read) |
| I8 | Display snapshots (status name and category, assignee name) in activity values | N4, C3 | `schema.ts:355–356` | Verified (read) |
| I9 | `UNIQUE (project_id, position) DEFERRABLE` on `project_statuses` | C6 | Test H | Verified (ran) |
| I10 | Indexes on the five user-reference columns, needed only if users become deletable | S7 | Migration lines 133–142 | Verified (read) |

## 9. What holds up

- **Cross-tenant writes fail in the database.** The composite foreign keys reject them (TECHNICAL §4; tested in Task 1.2). The only remaining gap is the global user references (S7).
- **"Done" is decided by the category, never by the status name**, so custom statuses can be renamed safely. The cost is C1.
- **No stored counters, so nothing can drift.** The cost is P4.
- **UUIDv7 keys give inserts locality and a stable tiebreaker.** With a matching index, a keyset page took 0.05 ms (test B5).
- **Value sets are `CHECK` constraints**, so changing one is a single ordinary migration (TECHNICAL §5).

## 10. Limits of this critique

- v1 has no resolvers, so the N+1 and authorization findings describe the work the contract requires, and the query counts are estimates.
- Timings are warm-cache, on a laptop with tmpfs storage. Extrapolations are linear and marked Suspected, and cold I/O would be worse.
- The concurrency findings (C4, C5) are reasoned, not reproduced.
- The test data has 2 activity rows per task, against an assumed baseline of 10.
- Out of scope: Part 2 and 3 code (not written yet), the auth stub, and infrastructure such as connection pooling and replicas.

## Appendix: checks run

All checks ran on PostgreSQL 18.7 with `0000_v1_schema.sql` unchanged, on the seed data described in §1. Every write was rolled back.

The files in `docs/critique/probes/` are exactly what ran:

- `seed.sql` loads the test data.
- `checks.sql` and `checks.log` hold checks A to P.
- `checks2.sql` and `checks2.log` rerun G2 and add B4 and B5. In the first run, user 1 had no task in organization 2, so the invalid timezone was never evaluated and the query succeeded.

The seed uses `random()`, so a rerun gives slightly different counts. To reproduce from the repo root:

```sh
docker run -d --rm --name critique-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=critique \
  -p 127.0.0.1:55432:5432 --tmpfs /var/lib/postgresql:rw,size=4g postgres:18
until docker exec critique-pg pg_isready -U postgres -d critique; do sleep 1; done
docker exec -i critique-pg psql -U postgres -d critique -v ON_ERROR_STOP=1 -q < db/migrations/0000_v1_schema.sql
docker exec -i critique-pg psql -U postgres -d critique -v ON_ERROR_STOP=1 < docs/critique/probes/seed.sql
docker exec -i critique-pg psql -U postgres -d critique < docs/critique/probes/checks.sql
docker exec -i critique-pg psql -U postgres -d critique < docs/critique/probes/checks2.sql
docker stop critique-pg   # --rm and tmpfs: nothing is left behind
```

| Check | What | Result | Finding |
|---|---|---|---|
| A1 | Overdue query (TECHNICAL §2) for user 1 (13,426 finished, 5,333 open) | 13,017 index entries; 91,494 buffers; 26 ms for 50 rows | P3 |
| A2 | Same query for a typical user | 181 entries; 0.9 ms | P3 |
| B1 | Column page (TECHNICAL §2), first page of the 127,517-task Done column | Primary-key walk; 0.02 ms | P2 |
| B2 | B1 with a partial `(project_id, status_id, id)` index | 0.08 ms | P2, I1 |
| B3 | The same column query ordered by `due_date` (In Progress column, 19,775 tasks) | Read all 19,775 rows and top-N sorted them; 15 ms | P2, I4 |
| B4 | Column page, last page (`checks2.sql`) | Primary-key walk; 999,805 rows discarded; 270 ms for 16 rows | P2 |
| B5 | B4 with a partial `(project_id, status_id, id)` index (`checks2.sql`) | Index-only scan; 6 buffers; 0.05 ms | P2, I1 |
| C1 | Column counts (TECHNICAL §2), 200,000-task project | 196,078 rows; plain index scan; 21,014 buffers; 35 ms | P4 |
| C2 | Same, with `count(t.status_id)` | Index-only scan; 172 buffers; 26 ms | P4, I6 |
| D1 | Delete an unused status | `tasks_status_fk` check: 53 ms (sequential scan) | P1 |
| D2, D3 | Plans for the FK lookup and the `deleteStatus` move | Both sequential scans of `tasks` | P1 |
| D4 | D1 with a full `(project_id, status_id)` index | FK check 0.17 ms | P1, I1 |
| E1 | Delete a 2,000-task organization (after unassigning its tasks) | 2.5 s: 50 × `tasks_status_fk` = 2.39 s; `task_activities` cascade 91 ms | P1 |
| E2 | Plan for the `task_activities` organization cascade | Sequential scan | P1, I2 |
| F | Remove a member from the 200,000-task organization | Unassign read 201,800 rows for 19,168 (151 ms); FK check 15 ms | P1, I3 |
| G1 | Organization with no settings row | Its overdue task missing from the overdue query | C2 |
| G2 | Invalid timezone in one organization (`checks2.sql`) | Accepted; the user's cross-organization overdue query then failed | C2 |
| G3 | `default_statuses` default and malformed values | Default `'[]'::jsonb`; both malformed values accepted | C2 |
| H | Duplicate status `position` | Accepted | C6, I9 |
| I | `UPDATE` / `DELETE` on `task_activities` | Both succeeded | C3 |
| J | Non-member as comment author and as task creator | Both accepted | S7 |
| K | Task insert into an archived project | Accepted | C6 |
| L | Change "Done" to the `started` category on the 200,000-task project | Overdue 16,452 → 143,969; activity rows unchanged at 403,600 | C1 |
| M | Demote an organization's only owner | 0 owners left; accepted | C4, S2 |
| N | Raw SQL `UPDATE` on a task | `updated_at` unchanged | C6 |
| O | Table and index sizes | Listed in P5 | P5 |
| P | RLS status | `relrowsecurity = false`; 0 policies | S3 |
