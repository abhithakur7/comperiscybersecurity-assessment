# Task 1.3: My assessment of the AI critique

This is my written analysis of the AI critique in [`ai-critique.md`](ai-critique.md), which reviewed schema v1 (commit `d1bf5a0`). Finding IDs such as P1 and S2 refer to that document.

## Do I agree with the critique?

Mostly. Of its 24 findings, the AI tested 13 with real numbers rather than asserting them. It ran the documented queries against a seeded Postgres and reported what the database actually did:

- Deleting a 2,000-task organization took 2.5 s, because foreign-key checks scan every tenant's tasks (P1).
- The last page of a large board column threw away 999,805 rows to return 16 (P2).
- Changing one status's category raised a project's overdue count from 16,452 to 143,969 without writing a single history row (C1).

These are findings I can check and argue with, not opinions.

Where I disagree is N1, which I think is overrated. The critique ranks it High, but it is a guess about resolvers that don't exist yet. Its figure of about 300 queries per 50-task page is an estimate of what naive resolvers would do. Part 2 can batch from the start, so that problem never has to exist.

## What did it miss?

**The login stub.** The stub trusts whatever user id the client sends. The critique puts the auth stub out of scope in §10, but every authorization finding it makes assumes the caller's identity is real. So the stub can't be scoped out.

**Organization lifecycle.** There is no way to create, suspend or delete an organization, and there is no platform admin. Every mutation in the schema works inside an organization that already exists. The only way to create or remove an organization is to write to the database directly. Even then, deleting one fails until all its tasks are unassigned, because `tasks_assignee_fk` has no delete action (`schema.ts:262–267`).

## What would I fix first, and why?

1. **S2: an ADMIN can demote or remove an OWNER.** As written, an ADMIN can demote any OWNER to VIEWER, remove every OWNER except the last, and demote or remove every other ADMIN. The role rule is cheap to fix: it has to check the target's role as well as the caller's. The database should also refuse an organization with zero owners, which it accepts today. That part needs a trigger that locks the organization row, so that two concurrent demotions can't both succeed.
2. **S1: the `assignedTasks` leak.** `assignedTasks` can be reached on any user, and the documented query filters only on the assignee. If a resolver reuses that query for anyone other than the caller, a member of one organization can list a shared user's tasks in another. The fix is to check who is asking and limit the query to the caller's organizations. Like N1, this is Suspected, because the resolvers don't exist yet. It is still a fix-first item: a leak costs far more than slow pages, and one check prevents it.
3. **P2: board column paging.** One index on `(project_id, status_id, id)` took the last page from 270 ms to 0.05 ms. It fixes default paging by `id`. Other sort orders still read the whole column, which is fine at our size. The cost is size: on the critique's 1.2M tasks the new index is 76 MB, against 9.1 MB for the one it replaces, and column counts run at the same speed. That is worth it.

## What can wait

**P3, "my overdue tasks".** I would fix this later. The fix brings back `closed_at`, the stored copy that v1 replaced with a join on the status. In the critique's test a typical user's query took 0.9 ms. A heavy user with 13,426 finished tasks took 26 ms, because the query read 13,017 index entries to return 50 rows. That is still fine at our size. I'll revisit it as we approach 100x.

The S2 trigger and the P2 index shipped as migration 0001. The Part 2 API builds the S1 check. The S2 role rule is documented only, in [`docs/migration-0001.md`](../migration-0001.md).
