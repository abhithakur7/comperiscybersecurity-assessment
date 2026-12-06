# Migration 0001: the fix-first items from Task 1.3

The Task 1.3 analysis (`docs/critique/analysis.md`) puts three critique findings first: S2, S1 and P2. Migration `db/migrations/0001_fix_first.sql` carries the database part of S2 and all of P2. The S2 role rule (R1) and the S1 check (R2) belong in resolvers. The Part 2 API builds R2; R1 is documented only, because Part 2 only needs task queries and the trigger already stops zero owners. v1 stays as the critique reviewed it, at commit `d1bf5a0`: `0000_v1_schema.sql` and `TECHNICAL.md` are unchanged.

| Finding | Fixed in | Proof |
|---|---|---|
| S2: the database accepts zero owners (and C4's race) | 0001: trigger | `db/tests/owner-invariant.test.ts` |
| P2: paging a board column | 0001: index | `db/probes/p2-board-page.sql` and `.log` |
| S2: an ADMIN can demote or remove an OWNER | R1, documented only | None: the Part 2 API has no member mutations |
| S1: `assignedTasks` across tenants | Part 2: R2 | `api/test/authorization.test.ts` |

## 1. P2: the board column index

0001 replaces `tasks_project_status_idx (project_id, status_id) WHERE deleted_at IS NULL` with `tasks_project_status_id_idx (project_id, status_id, id) WHERE deleted_at IS NULL`. With `id` last, one column's page in id order is a single index range. The new index has the same leading columns and predicate as the old one, so it also serves the board counts and status filters. It comes from `db/schema.ts` through `pnpm db:generate`, as TECHNICAL §5 describes.

Measured on the critique's seed (1.2M tasks, a 200,000-task project), with 0001 applied on top of the seeded v1 database:

| Check | v1 | After 0001 |
|---|---|---|
| B4: last page of the Done column (127,440 tasks), query as in TECHNICAL §2 | Walked the primary key, discarded 999,805 rows: 270 ms | Index scan, 6 buffers: 0.010 ms |
| B1: first page of the same column | Primary-key walk, 0.02 ms (the project's ids happened to come first) | Index scan, 6 buffers: 0.023 ms |
| C1: column counts, `count(t.id)` | Plain index scan, 21,014 buffers: 35 ms | Index-only scan, 1,633 buffers: 30 ms |
| C2: column counts, `count(t.status_id)` | Index-only, 189 buffers: 27 ms | Index-only, 1,630 buffers: 31 ms |
| Index size | 9.1 MB | 76 MB |
| Building the index | | 390 ms |

The v1 figures for B4, B1 and C1 are from the critique's run. The v1 C2 figure and the v1 index size come from the same run as the new figures, with the v1 index rebuilt in a rolled-back transaction. Timings are warm-cache, so the buffer counts are the more reliable comparison.

**The cost is size.** The new index is about 8 times the size of the one it replaces. B-tree deduplication stores a repeated key once with a list of its rows. Nearly every key in the v1 index repeats, while adding `id` makes every key unique. At 100x that is roughly 7.6 GB against 0.9 GB, a linear extrapolation (Suspected). Keeping both indexes would cost more still, so 0001 replaces the old one rather than adding a second.

**Still open:** other sort orders still read and sort the whole column (critique I4). The status foreign-key check from P1 needs a full, non-partial index. Neither was picked.

**Production:** the migrator runs every pending file in one transaction (TECHNICAL §5), so 0001 uses a plain `CREATE INDEX`, which blocks writes to `tasks` while it builds. On a large production table this would ship outside `db:migrate`: first `CREATE INDEX CONCURRENTLY` for the new index, then `DROP INDEX CONCURRENTLY` for the old one.

## 2. S2 and C4: an organization keeps at least one owner

Two triggers on `organization_members` fire when a row stops being an owner: a demotion, a removal, or a move to another organization. Each one runs `organization_members_keep_owner()`. That function locks the organization's row and then refuses the change if no owner is left. The error is SQLSTATE `23514` (check_violation), with constraint `organization_members_owner_required`.

- **The check runs after each row (AFTER), not before.** A statement that demotes every owner at once is checked against its end state. A BEFORE trigger would still see the other owners and let it through.
- **The lock is `FOR NO KEY UPDATE`.** It conflicts with itself, so two owner changes in one organization run one after the other. It doesn't conflict with the `FOR KEY SHARE` lock that every foreign-key check against `organizations` takes. That covers each new project, label, member and `task_activities` row. With `FOR UPDATE`, all of those would wait while a role change is open.
- **Lock and count are separate statements.** Under READ COMMITTED the count then sees an owner change that committed while it waited for the lock.
- **Deleting an organization still works.** The cascade removes the organization row first, so the trigger finds nothing to lock and skips the check.
- **The check runs right away, not at commit.** To transfer ownership in one transaction, promote the new owner first, then demote the old one.
- **Isolation:** this holds under READ COMMITTED, the Postgres and Drizzle default, and under SERIALIZABLE. It does not hold under REPEATABLE READ (see §4).
- **Not covered:** an organization created with no members. Nothing in the API creates organizations (analysis, "Organization lifecycle"), so the trigger guards member changes only.

## 3. Resolver requirements

**R1 (S2 role rule).** `updateMemberRole` and `removeMember` check the target's current role as well as the caller's:

- Only an OWNER can change the role of, or remove, a member who is an OWNER or ADMIN.
- Only an OWNER can grant OWNER or ADMIN (unchanged from v1).
- The API keeps its own last-owner check, so the error is clear. It maps the trigger's `organization_members_owner_required` to the same GraphQL error, because concurrent requests can still pass the API check.
- These mutations run at READ COMMITTED, never REPEATABLE READ.

**R1 is documented only.** Part 2 only needs task queries, and the 0001 trigger already stops an organization from losing its last owner. The Part 2 API has no member mutations, so R1 is the rule they must follow when they are added.

**R2 (S1).** `assignedTasks` always limits tasks to the caller's organizations, including when the user is the caller. An `organizationId` that isn't one of the caller's organizations returns nothing. `User.memberships` gets the same filter, because the critique found it has the same shape. TECHNICAL §2's "no membership check" query stays as v1 documented it. This is the corrected version (`$1` is the user, `$2` the caller):

```sql
SELECT t.id, t.title, t.due_date, t.priority, p.name AS project, s.name AS status
FROM tasks t
JOIN organization_settings os ON os.organization_id = t.organization_id
JOIN project_statuses s ON s.id = t.status_id
JOIN projects p ON p.id = t.project_id
WHERE t.assignee_id = $1
  AND t.organization_id IN (SELECT organization_id FROM organization_members WHERE user_id = $2)
  AND t.deleted_at IS NULL
  AND t.due_date < (now() AT TIME ZONE os.timezone)::date
  AND s.category NOT IN ('completed', 'canceled')
ORDER BY t.due_date, t.id
LIMIT 50;
```

On the critique's seed, user 1 belongs to organizations 1–5 and has 1,560 overdue tasks, all in organization 1. For user 11, a caller who belongs only to organization 2, the v1 query would return them; this one returns none. `memberships` with the same filter returns only organization 2.

**Proof.**
- **R1, when the mutations are built:** a table of resolver tests: the caller is OWNER or ADMIN, the target is OWNER, ADMIN or MEMBER, for each of the two mutations. When an ADMIN targets an OWNER or ADMIN, the result is FORBIDDEN and nothing is written. A further test checks that the trigger's error maps to the API's last-owner error.
- **R2, in `api/test/authorization.test.ts`:** user X belongs to organizations A and B, and caller Y only to A.
  - `task.assignee.assignedTasks` returns only A's tasks.
  - `organizationId: B` returns nothing.
  - X's own `viewer.assignedTasks` returns both.

## 4. How 0001 was proven

**Applies on top of v1.**
- `pnpm db:migrate` on the dev database, which was at v1, recorded the second migration. The new index and both triggers are present.
- `pnpm db:check` and `pnpm typecheck` pass.

**Trigger tests: `pnpm test:db`.** The test file creates a throwaway database, applies every migration with Drizzle's migrator, runs 8 cases and drops the database. The tests were written before 0001 and run against v1 first:

| Case | v1 only | With 0001 |
|---|---|---|
| Demoting the only owner is refused | Fail | Pass |
| Removing the only owner is refused | Fail | Pass |
| Demoting one of two owners is allowed | Pass | Pass |
| Demoting every owner in one statement is refused | Fail | Pass |
| Transfer in one transaction (promote, then demote) is allowed | Pass | Pass |
| Deleting an organization still cascades | Pass | Pass |
| Two demotions at the same time | Fail: 0 owners left | Pass |
| An open demotion doesn't block other writes in the organization | Pass | Pass |

How the concurrency test works:
1. Two connections each begin a transaction and count the owners. Both see 2, so both pass the API's last-owner check.
2. The first demotes owner A. The second demotes owner B.
3. A third connection polls `pg_blocking_pids` until the second transaction is waiting on the first. That forces the overlap instead of leaving it to timing.
4. The first commits. The second then fails with `23514`, and B remains the only owner.

On v1 both transactions committed and the organization had no owner left. That reproduces the race the critique marked Suspected (C4).

**One-off checks, outside the suite.** These ran on a throwaway database with 0000 and 0001 applied; the transcript has the output.
- **REPEATABLE READ:** the same race left 0 owners. The second transaction keeps the snapshot it took before the first committed. This is why R1 excludes that level.
- **SERIALIZABLE:** the second transaction failed with `40001` (could not serialize), and 1 owner remained.
- **`FOR UPDATE` in place of `FOR NO KEY UPDATE`:** a project insert in the organization hit its 1-second timeout. It was waiting for the foreign key's `FOR KEY SHARE` lock on the organization row. So the last test case would catch that change.

**P2 probe.** `db/probes/p2-board-page.sql` reruns the critique's B1, B4, C1 and C2 on its seed. It also compares index sizes, rebuilding the old index in a rolled-back transaction. The output, including how long the 0001 migration took, is in `p2-board-page.log`. The file header has the commands to reproduce it.
