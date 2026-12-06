# Task 2.2: Task Board UI

A React 19 + TypeScript board for the Task 2.1 API, built with Vite. It uses Apollo Client 4 on graphql 17 and Recharts for the chart. It shows:
- one Kanban column per project status;
- summary stats and a chart of tasks by priority;
- a filter bar;
- loading, error and empty states;
- beyond the brief: dragging cards between columns, and adding, renaming and deleting tasks ([section](#beyond-the-brief-changing-tasks));
- beyond the brief: a login page and Log out ([last section](#beyond-the-brief-login)).

## Run it

From the repo root, with the API running (see [`api/README.md`](../api/README.md)):

```sh
pnpm db:up && pnpm db:migrate && pnpm db:seed   # once
pnpm api:dev                                    # http://localhost:4000/graphql
pnpm web:dev                                    # http://localhost:5173
```

Vite forwards `/graphql` and `/auth` to the API on port 4000, so the browser stays on one origin and the API needs no CORS setup. Log in as a seeded user: `ada@`, `ben@`, `chen@`, `dana@`, `eli@` or `fay@example.test`, each with the dev password **`taskboard-dev`** (roles in [`api/README.md`](../api/README.md#run-it)). Ben sees only Acme, and Chen only Globex. Eli, an Acme viewer, gets a read-only board.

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
| [`src/App.tsx`](src/App.tsx) | The shell: the login page or the board, the project picker, the user and Log out, and one Apollo client per login. |
| [`src/apollo.ts`](src/apollo.ts) | The Apollo client: back to the login page on `UNAUTHENTICATED`, plus cache rules that merge cursor pages per column. |
| [`src/graphql/`](src/graphql) | The three queries (and, beyond the brief, the mutations), with hand-written types that mirror `api/schema.graphql`. |
| [`src/boardFilter.ts`](src/boardFilter.ts), [`src/priority.ts`](src/priority.ts) | The filter state and its conversion to the API's `TaskFilter`; priority labels and colors. |

## Checked

- **graphql 17:** before any board code, Apollo Client 4.3.9 was installed with graphql 17.1.0 in a scratch directory: one graphql copy, no peer warnings. A script against the real API then checked six things:
  - documents parse;
  - the `x-user-id` header (the login stub at the time) reaches the API;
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
  - Each seeded user sees only their organizations' projects. Checked again after login replaced the dev user switcher: Ada and Eli in the browser, all six through the Vite proxy.

## State management and component architecture

**Server data lives in Apollo Client.** Its cache, with `relayStylePagination`, merges each column's pages into one list, so the board has no hand-written paging state: "Load more" asks for the next page and the cache appends it.

**One Apollo client per login**, so logging in as someone else never shows the last user's cached tasks.

**One filter, owned by TaskBoard.** TaskBoard keeps the filter state and passes it down. The columns, the summary stats and the chart all query with that same filter, so their numbers always match.

**Each column runs its own query** and pages on its own. A big Done column loads in its own pages and doesn't slow the other columns.

**Overdue comes from the API.** Cards and counts use the API's `isOverdue`, so the browser never decides what is overdue.

**Loading, error and empty states per column.** Each column shows its own skeleton, error or "No tasks" state. A failed "Load more" keeps the cards already shown.

**Small components.** TaskBoard owns the filter, App owns the session and its client, and each column owns its own query. The rest (the filter bar, the summary strip and the state components) just render their props. Cards render their props, and for editors a card also holds its own rename state and calls the shared board actions.

## Beyond the brief: changing tasks

Added before Part 3, with approval (`docs/ASSUMPTIONS.md` #11), on the API's task mutations (`api/README.md`, last section).

- **Move:** drag a card to another column, with the mouse, touch or the keyboard. On a focused card, Space or Enter picks it up, Left and Right choose the column, Space or Enter drops it, and Escape cancels. Screen readers hear each step, with the task's title and the columns' names. A column has no order, so a drop on the card's own column changes nothing.
- **Add:** "Add task" at the top of each column takes a title; the API fills in the rest.
- **Edit and delete:** the card's "…" menu renames the card inline, or deletes it after asking once.
- **Viewers** get a read-only board: no dragging, no "Add task", no menu. The API refuses their changes anyway.

How it works:

- **Optimistic, then confirmed.** A move, rename or delete shows at once. If the API refuses it, Apollo drops the guess, the card goes back, and a banner says why. Adding waits for the API, which picks the new task's priority.
- **The cache is edited, not refetched** (`src/taskCache.ts`). The card leaves its old column's list and joins the new one, and the column counts follow. Then the summary is fetched again, for the overdue count and the chart. Lists cached for other filters are dropped, so they load fresh when that filter is picked again.
- **New and dropped cards go on top** of their column until a reload. A column loads in pages, in creation order, so the card's own place may not be loaded yet. When that page loads, the card still shows once.
- **The filters still hold.** A card that no longer matches them leaves the board, with a notice saying so.

| File | What it does |
|---|---|
| [`src/boardActions.tsx`](src/boardActions.tsx) | The actions (move, add, rename, delete), handed to the columns and cards through context. |
| [`src/taskCache.ts`](src/taskCache.ts) | The cache edits behind them. |
| [`src/components/Lanes.tsx`](src/components/Lanes.tsx) | The columns and dragging between them: keyboard moves, screen reader announcements. |
| [`src/components/BoardCard.tsx`](src/components/BoardCard.tsx), [`CardMenu.tsx`](src/components/CardMenu.tsx), [`AddTask.tsx`](src/components/AddTask.tsx) | A draggable card with inline rename; its menu; the "Add task" field. |

Checked in the browser, against the live API and the seeded data:
- An added card shows under the field, and its column count and the total follow.
- A keyboard move and a pointer move each land in the new column and are still there after a reload. After a keyboard move, the focus follows the card.
- With requests made to fail in the tab, a moved card shows in its new column at once, goes back when the request fails, and a banner explains.
- Rename, and delete with its confirmation, work by mouse and by keyboard and survive a reload.
- In the 54-task Done column, a new card shows on top, and still shows once after every page has loaded.
- With "Overdue only", a card moved to Done leaves the board with a notice, and the total and overdue count both drop by one.
- After a move, picking a filter used earlier shows the card in its new column. With the other filters' lists kept, it showed in the old one.
- As Eli (viewer): no dragging, no "Add task", no menu.
- No errors or warnings in the console.

**Risk: dnd-kit.** `@dnd-kit/core` 6.3.1 is the latest stable release and works on React 19.3, but there has been no release since December 2024.
- Its type files use the global `JSX` namespace that `@types/react` 19 removed. That only shows with `skipLibCheck: false`, and `web/` uses `true`.
- Its successor, `@dnd-kit/react`, is still pre-1.0 (0.5.3).
- The dnd-kit code is in `Lanes.tsx`, `BoardColumn.tsx` and `BoardCard.tsx`, so replacing it touches those three files.
- It added 62 kB to the bundle (858 kB to 920 kB, minified).

## Beyond the brief: login

Added before Part 3, with approval (`docs/ASSUMPTIONS.md` #13), on the API's login routes (`api/README.md`, last section). It replaces the dev user switcher.

- **Login page:** email and password. A wrong email and a wrong password get the same message, because the API gives one answer for both.
- **The cookie is the API's.** It is httpOnly, so the board never sees it and sends no header of its own; the browser attaches the cookie to every `/graphql` request.
- **Back to the login page** on any `UNAUTHENTICATED` answer: no session on load, an expired session, or a logout in another tab. Only the current client can do this, so a late answer for a previous login changes nothing.
- **Log out** in the top bar, next to the user's name. If the API doesn't confirm it, the board stays with an error, because the session would still work.

| File | What it does |
|---|---|
| [`src/components/LoginPage.tsx`](src/components/LoginPage.tsx) | The form, posting JSON to `/auth/login`. |
| [`src/App.tsx`](src/App.tsx), [`src/apollo.ts`](src/apollo.ts) | The session's client, the switch to the login page, and Log out. |

Checked in the browser, against the live API and the seeded data:
- A wrong password shows the message; the right one shows Ada's board, which survives a reload.
- Page scripts can't read the session cookie.
- Log out shows the login page, the API then answers 401, and Back stays on the login page.
- Eli, logging in with the email in capitals, sees only Acme's two projects, with no "Add task" and no card menu.
- With Eli's session deleted in the database, the next request (ticking "Overdue only") shows the login page.
- A logout the API never answers keeps the board, with "Couldn't log out. Try again."
- GraphiQL on port 4000 gets the same cookie.
- No errors in the console.

Also through the Vite proxy, with curl: all six seeded users log in and see only their organizations' projects.

## Known limits

- **Two quick moves of the same card can be applied out of order.** Each drop sends its own `updateTask` (`src/boardActions.tsx`), and nothing in the board or the API keeps two moves of one card in order. If a card is dragged twice before the first move is answered and the API handles the second request first, the card ends up in the column it was dropped in first, not last. Not reproduced in the browser, since it needs the requests to arrive out of order. Not fixed here: the RFC describes the fix, one move in flight per card plus a version check on the server ([`docs/RFC.md`](../docs/RFC.md) §3, "Two quick drags of the same card").
