# RFC: A fast task board for large projects

| | |
|---|---|
| **Status** | Draft, open for comments |
| **For** | The engineering team and the product manager |
| **Date** | 2026-12-06 |

**About this RFC.** The slow board in §1 is the one the brief's scenario describes; it isn't code in this repo. The Part 2 API and board ([`api/`](../api), [`web/`](../web)) are a working prototype of the option this RFC recommends. Figures marked *measured* come from that prototype. Figures marked *assumed* are estimates, not measurements ([`ASSUMPTIONS.md`](ASSUMPTIONS.md)).

## 1. Problem

The platform serves 500+ organizations, and users report that the task board is unusably slow for projects with 2,000+ tasks: a page load takes 6–8 s. The current board has three causes, and each grows with the project:

1. **One query loads every task.** The database reads the whole project, the server serializes it, and the browser downloads and parses it before the first card shows. At about 1 KB per card, that is about 2 MB of JSON at 2,000 tasks *(assumed)*.
2. **The browser renders every card,** including hundreds in Done that nobody scrolls to.
3. **Every change refetches everything.** A filter change or a drag-and-drop reorder runs the full query again, so each costs about as much as a page load *(assumed)*.

So the board gets slower as each project grows, and the biggest projects are hit first.

**What we don't know yet** is how the 6–8 s splits between the database, the network, parsing and rendering. Phase 0 (§4) measures it.

## 2. Options

### Option 1: Client only

Keep the single query. Virtualize the columns so only visible cards render, filter in memory, and update the cache from the mutation's result instead of refetching.

- **Fixes:** rendering and refetching.
- **Leaves:** every task is still downloaded and parsed, so the first load still grows with the project.
- **Effort:** small, client only *(assumed)*.

### Option 2: Server-paged board

Each column loads its own cursor page. Filters and counts run in SQL. Mutations return the changed task, and the client updates its cache instead of refetching.

- **Fixes:** load time, filtering and refetching. The first load costs page size × number of columns, not project size: with 20 cards a page and 5 columns, 100 cards whether the project has 2,000 tasks or 200,000.
- **Leaves:**
  - "Load more" replaces seeing every card at once. This is a product change.
  - The counts come from a second query.
  - The board's index is about 8× bigger: 9.1 MB to 76 MB on the seed below *(measured)*.
- **Effort:** medium, API and client *(assumed)*. The prototype exists.

### Option 3: Local-first sync

The client keeps a copy of the project in IndexedDB, and the server pushes changes over a socket.

- **Fixes:** everything after the first sync, and it adds real-time updates.
- **Leaves:** the biggest build: a sync protocol, conflict handling, and checking each tenant's permissions on the change stream. The first sync of a big project is still slow.
- **Effort:** large, with new infrastructure *(assumed)*.

### Evidence for Option 2 *(measured on the prototype)*

- **Batching:** a 50-task page with each card's status, assignee, creator, labels and overdue flag takes 5 SQL queries. Without batching it took 195.
- **Paging a big column:** on a seeded Postgres with 1.2M tasks, one project has 200,000 tasks and a 127,440-task Done column. The last page of that column took 270 ms before the board index and 0.010 ms after. Counting the tasks in every column took about 30 ms. These are warm-cache timings ([`migration-0001.md`](migration-0001.md) §1).

## 3. Recommendation: Option 2

Option 2 removes all three causes, and its first load doesn't grow with the project. Option 1 leaves the first load growing with the project. Option 3 is the biggest build, and its first sync of a big project is still slow. We add Option 1's virtualization only if Phase 0 shows that rendering is a large share of the 6–8 s.

### How it works

- **Columns.** Each status column queries its own tasks, 20 a page, with the board's filter. The cursor is opaque to the client.
- **Counts and stats.** One summary query, with the same filter, returns the count per column, the overdue count and the priority split. The numbers and the cards always describe the same tasks.
- **No refetch after a change.** `updateTask` returns the changed task. The client moves the card between its cached columns, adjusts the counts, and fetches only the summary again.
- **Reordering within a column.** Each task gets a fractional rank key. A card dropped between two others gets a key between theirs, so a reorder writes one row and no other card moves. Columns page in `(rank, id)` order, on an index on `(project_id, status_id, rank, id)` that replaces the prototype's `(project_id, status_id, id)`.

### Two quick drags of the same card

A user drags a card from To do to In progress, then straight on to Done. The board sends two updates. If the second reaches the server first, the first then overwrites it. The server ends at In progress while the board shows Done, until the next reload. The prototype has this gap: whichever request arrives last wins. Two changes close it:

1. **One move in flight per card.** While a card's move is in flight, a new drop only replaces the target the client will send next. When the first answer comes back, the client sends the latest target, unless the server already has it. The card shows the latest drop throughout.
2. **Stale writes are refused.** Each task gets a `version` that every update increments. `updateTask` takes an optional `expectedVersion`. A mismatch is refused with `CONFLICT` and the current task, which the board then shows, with a notice. This covers what the queue can't: the same card moved in two tabs, or by two people.

We need both. With the version check alone, both drags would carry the same version, so the server would refuse the user's own second drag.

## 4. Implementation plan

Phases 1 and 2 start from the prototype. Durations are estimates *(assumed)*.

| Phase | What ships | Time |
|---|---|---|
| 0. Measure | On the current board: browser timing from navigation to a ready board, response sizes, and server time per resolver. This gives the baseline and the split of the 6–8 s. | 1 week |
| 1. API | The column query and the summary query. `rank` and `version` columns, with rank backfilled from the current order. The new index, built with `CREATE INDEX CONCURRENTLY`. `updateTask` returns the task and takes `expectedVersion`. All of it is additive. | 2 weeks |
| 2. Board | A query per column, cache updates instead of refetches, the per-card move queue, and virtualization if Phase 0 calls for it. All behind a flag. | 2 weeks |
| 3. Rollout | As in §6. | 3–4 weeks |

## 5. Performance targets

Measured in the browser for real users, at p75 and p95 over a week, split by project size so the big projects aren't hidden by the many small ones.

| Metric | Today | Target |
|---|---|---|
| Board ready: the first page of every column and the summary shown | 6–8 s at 2,000+ tasks | p75 ≤ 1.5 s and p95 ≤ 2.5 s at 2,000 tasks, staying the same as projects grow |
| Filter change, to the updated board | A full refetch, about a page load *(assumed)* | p75 ≤ 500 ms |
| Drag and drop | A full refetch | The card moves at once. The server confirms within p95 ≤ 300 ms. Nothing is fully refetched. |
| API server time | Unknown until Phase 0 | Column page p95 ≤ 100 ms. Summary p95 ≤ 200 ms. |
| Guardrails | The Phase 0 baseline | The error rate and tasks moved per session are no worse than today. |

The prototype's figures are database timings only: on a 200,000-task project, a column's last page took 0.010 ms and the column counts about 30 ms *(measured, warm cache)*. The API's server times are measured in Phase 0.

## 6. Rollout

- **A flag per organization.** An organization sees one board everywhere, and turning the flag off is the kill switch.
- **Stages:**
  1. Our internal organizations.
  2. An opt-in beta for the organizations with the biggest projects.
  3. 10%, then 50%, then 100% of organizations.

  A stage moves on only after a week *(assumed)* in which it meets the §5 targets and guardrails.
- **Database changes ship first** (Phase 1). The old board doesn't see them.
- **Nothing breaks for the old board:**
  - All API changes are additive. `expectedVersion` is optional, and the new columns have defaults.
  - The old fetch-everything query stays, marked `@deprecated`, until nothing calls it. Only then is it removed.
  - Until the old board is gone, a reorder from either board writes both the old order and the rank, so a card has the same place on both boards.
