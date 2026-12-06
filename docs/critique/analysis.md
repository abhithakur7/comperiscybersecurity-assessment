# Task 1.3: My assessment of the AI critique

This is my written analysis of the AI critique in [`ai-critique.md`](ai-critique.md), which reviewed schema v1 (commit `d1bf5a0`). Finding IDs such as P1 and S2 refer to that document.

## Do I agree with the critique?

Mostly. The findings are tested with real numbers rather than asserted. The AI ran the documented queries against a seeded Postgres and reported what the database actually did:

- Deleting a 2,000-task organization took 2.5 s, because foreign-key checks scan every tenant's tasks (P1).
- The last page of a large board column threw away 999,805 rows to return 16 (P2).
- Changing one status's category raised a project's overdue count from 16,452 to 143,969 without writing a single history row (C1).

These are findings I can check and argue with, not opinions.

Where I disagree is N1, which I think is overrated. The critique ranks it High, but it is a guess about resolvers that don't exist yet. Its figure of about 300 queries per 50-task page is an estimate of what naive resolvers would do. Part 2 can batch from the start, so that problem never has to exist.

## What did it miss?

**The login stub.** Everything trusts the `x-user-id` header, and the critique never mentions it. Whoever sends the header is treated as that user, so every authorization check the critique examines starts from an identity the server never verified.

**Organization lifecycle.** There is no way to create, suspend or delete an organization, and there is no platform admin. Every mutation in the schema works inside an organization that already exists. The only way to create or remove an organization is to write to the database directly.

**Removing a member or deleting an organization.** Both are blocked until the affected tasks are unassigned, because `tasks_assignee_fk` has no delete action (`schema.ts:262–267`). The critique measured how slow this is (P1). But it is a design issue, not just a slow one.

## What would I fix first, and why?

1. **S2: an ADMIN can demote or remove an OWNER.** As written, an ADMIN can demote any OWNER to VIEWER, remove every OWNER except the last, and demote or remove every other ADMIN. The fix is cheap: the role rule has to check the target's role as well as the caller's. The database should also refuse an organization with zero owners. Today it accepts one.
2. **S1: the `assignedTasks` leak.** `assignedTasks` can be reached on any user, and the documented query filters only on the assignee. If a resolver reuses that query for anyone other than the caller, a member of one organization can list a shared user's tasks in another. The fix is to check who is asking and limit the query to the caller's organizations.
3. **P2: board column paging.** One index on `(project_id, status_id, id)` took the last page from 270 ms to 0.05 ms.

## What can wait

**P3, "my overdue tasks".** I would fix this later. The fix brings back `closed_at`, the stored copy that v1 replaced with a join on the status. In the critique's test a typical user's query took 0.9 ms. A heavy user with 13,426 finished tasks took 26 ms, because the query read 13,017 index entries to return 50 rows. That is still fine at our size. I'll revisit it as we approach 100x.
