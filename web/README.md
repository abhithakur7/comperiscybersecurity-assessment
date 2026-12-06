# Task 2.2: Task Board UI

A React 19 + TypeScript board for the Task 2.1 API, built with Vite. It uses Apollo Client 4 on graphql 17 and Recharts for the chart. It shows:
- one Kanban column per project status;
- summary stats and a chart of tasks by priority;
- a filter bar;
- loading, error and empty states.

## Run it

From the repo root, with the API running (see [`api/README.md`](../api/README.md)):

```sh
pnpm db:up && pnpm db:migrate && pnpm db:seed   # once
pnpm api:dev                                    # http://localhost:4000/graphql
pnpm web:dev                                    # http://localhost:5173
```

Vite forwards `/graphql` to the API on port 4000, so the browser stays on one origin and the API needs no CORS setup. The **Dev user** menu sets the `x-user-id` header that the API's login stub reads (dev only). Switch to Ben to see only Acme, or to Chen to see only Globex.

## Where the code is

| File | What it does |
|---|---|
| [`src/components/TaskBoard.tsx`](src/components/TaskBoard.tsx) | **The board component.** Holds the filter, runs the board query (columns + summary), and renders the filter bar, stats, chart and columns. |
| [`src/components/BoardColumn.tsx`](src/components/BoardColumn.tsx) | One status column. It queries its own cards, 20 per page, with "Load more"; the header count comes from the summary. |
| [`src/components/FilterBar.tsx`](src/components/FilterBar.tsx) | Filters: priority chips, an assignee picker (including Unassigned), overdue only, and Clear. |
| [`src/components/SummaryStats.tsx`](src/components/SummaryStats.tsx), [`PriorityChart.tsx`](src/components/PriorityChart.tsx) | The summary strip: total and overdue counts, and the priority split as one gradient bar (each color stop at its priority's share) with a legend. |
| [`src/components/PriorityIcon.tsx`](src/components/PriorityIcon.tsx) | Each priority's icon (Phosphor), colored from CSS variables, shared by the chips, the chart legend and the cards. |
| [`src/components/TaskCard.tsx`](src/components/TaskCard.tsx) | A compact card: priority icon and title, then due date, overdue, labels and the assignee's initials. |
| [`src/components/states.tsx`](src/components/states.tsx) | Loading skeletons, the error state (with Retry) and the empty state. Also maps errors to messages. |
| [`src/App.tsx`](src/App.tsx) | The shell: dev user switcher, project picker, and one Apollo client per user. |
| [`src/apollo.ts`](src/apollo.ts) | The Apollo client: the `x-user-id` header, plus cache rules that merge cursor pages per column. |
| [`src/graphql/`](src/graphql) | The three operations, and hand-written types that mirror `api/schema.graphql`. |
| [`src/boardFilter.ts`](src/boardFilter.ts), [`src/priority.ts`](src/priority.ts), [`src/devUsers.ts`](src/devUsers.ts) | The filter state and its conversion to the API's `TaskFilter`; priority labels and colors; the seeded dev users. |

## Checked

- **graphql 17:** before any board code, Apollo Client 4.3.9 was installed with graphql 17.1.0 in a scratch directory: one graphql copy, no peer warnings. A script against the real API then checked six things:
  - documents parse;
  - the header reaches the API;
  - two cursor pages merge into 40 unique tasks;
  - enums come back as names;
  - a missing user comes back as `CombinedGraphQLErrors` with code UNAUTHENTICATED;
  - a dead port comes back as a network error.
  
  TypeScript 7 typechecked the hooks with `skipLibCheck: false`.
- **In the browser, against the seeded data:**
  - Website relaunch: the column counts add up to the total (157).
  - "Load more" pages Done to all 54 tasks with no duplicates.
  - With High + Urgent + Overdue only, the stats (15), the chart (4 + 11) and the columns agree.
  - A filter that matches nothing shows the empty state, and Clear restores the board.
  - With the API stopped, the board and "Load more" show the error state, and Retry recovers.
  - Each dev user sees only their organizations' projects.

## State management and component architecture

**Server data lives in Apollo Client.** Its cache, with `relayStylePagination`, merges each column's pages into one list, so the board has no hand-written paging state: "Load more" asks for the next page and the cache appends it.

**One Apollo client per dev user.** Switching user creates a new client with an empty cache, so the board can't show the previous user's cached tasks.

**One filter, owned by TaskBoard.** TaskBoard keeps the filter state and passes it down. The columns, the summary stats and the chart all query with that same filter, so their numbers always match.

**Each column runs its own query** and pages on its own. A big Done column loads in its own pages and doesn't slow the other columns.

**Overdue comes from the API.** Cards and counts use the API's `isOverdue`, so the browser never decides what is overdue.

**Loading, error and empty states per column.** Each column shows its own skeleton, error or "No tasks" state. A failed "Load more" keeps the cards already shown.

**Small components.** TaskBoard owns the filter, App owns the dev user and its client, and each column owns its own query. The rest (the filter bar, the summary strip, the cards and the state components) just render their props.
