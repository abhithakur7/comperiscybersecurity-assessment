/**
 * The cache edits behind the board's mutations. The board shows what Apollo's cache holds,
 * so a change appears on screen by editing the cached column lists and counts.
 *
 * An optimistic mutation runs its edits twice: first on the guessed answer, in a layer
 * Apollo throws away if the mutation fails (so a failed move snaps back), then on the
 * server's answer.
 */
import type { ApolloCache, InMemoryCache } from '@apollo/client';
import { columnFilter } from './boardFilter';
import { BOARD, COLUMN_TASKS } from './graphql/operations';
import type { TaskCardFields, TaskFilter } from './graphql/types';

/** Cards per page in a column. */
export const COLUMN_PAGE_SIZE = 20;

/** Which board: the project, and the filter its columns and summary were queried with. */
export type BoardScope = { projectId: string; filter: TaskFilter };

/** A column's cached list. `first` isn't part of the cache key (apollo.ts), so any value finds it. */
const columnQuery = (scope: BoardScope, statusId: string) => ({
  query: COLUMN_TASKS,
  variables: { projectId: scope.projectId, filter: columnFilter(scope.filter, statusId), first: COLUMN_PAGE_SIZE },
});

/**
 * Takes a card out of a column's loaded list, every copy of it (see pinToColumn). A
 * column that was never loaded has nothing cached, and is left alone.
 */
export function removeFromColumn(cache: ApolloCache, scope: BoardScope, statusId: string, taskId: string) {
  cache.updateQuery(columnQuery(scope, statusId), (data) => {
    if (!data?.project) return;
    const { tasks } = data.project;
    const edges = tasks.edges.filter((edge) => edge.node.id !== taskId);
    return { ...data, project: { ...data.project, tasks: { ...tasks, edges } } };
  });
}

/**
 * Puts a card at the top of a column's loaded list. Columns are in creation order, but a
 * card that is added or dropped there goes on top, where it can be seen: its place in
 * creation order may be in a page that isn't loaded yet. When that page loads, the card
 * arrives a second time, and BoardColumn shows it once. After a reload it is back in
 * creation order.
 */
export function pinToColumn(cache: ApolloCache, scope: BoardScope, statusId: string, task: TaskCardFields) {
  cache.updateQuery(columnQuery(scope, statusId), (data) => {
    if (!data?.project) return;
    const { tasks } = data.project;
    // The cursor only matters for the last loaded edge, which `pageInfo.endCursor` stands for.
    const pinned = { __typename: 'TaskEdge' as const, cursor: '', node: task };
    const edges = [pinned, ...tasks.edges.filter((edge) => edge.node.id !== task.id)];
    return { ...data, project: { ...data.project, tasks: { ...tasks, edges } } };
  });
}

/**
 * Changes the column counts by the given amount per status, and the total by their sum.
 * The overdue count and the priority chart are left to the summary refetch that follows
 * every change (boardActions.tsx): the API decides those.
 */
export function adjustCounts(cache: ApolloCache, scope: BoardScope, delta: Record<string, number>) {
  cache.updateQuery({ query: BOARD, variables: scope }, (data) => {
    if (!data?.project) return;
    const { summary } = data.project;
    const total = Object.values(delta).reduce((sum, n) => sum + n, 0);
    const byStatus = summary.byStatus.map((row) => ({ ...row, count: row.count + (delta[row.status.id] ?? 0) }));
    return { ...data, project: { ...data.project, summary: { ...summary, total: summary.total + total, byStatus } } };
  });
}

/**
 * Forgets the column lists and summaries cached for this project under other filters.
 * They were loaded before the change, and picking that filter again would show them as
 * they were (queries read the cache first). Dropped, they load fresh. The current
 * filter's lists stay, with the pages already loaded.
 */
export function dropOtherFilters(cache: InMemoryCache, scope: BoardScope, statusIds: readonly string[]) {
  const name = (fieldName: string, args?: Record<string, unknown>) =>
    cache.policies.getStoreFieldName({ typename: 'Project', fieldName, args });
  const keep = new Set([
    ...statusIds.map((id) => name('tasks', { filter: columnFilter(scope.filter, id) })),
    name('taskSummary', { filter: scope.filter }),
    name('taskSummary'), // the board's unfiltered summary, for the assignee filter
  ]);
  cache.modify({
    id: cache.identify({ __typename: 'Project', id: scope.projectId }),
    fields: {
      tasks: (value, { storeFieldName, DELETE }) => (keep.has(storeFieldName) ? value : DELETE),
      taskSummary: (value, { storeFieldName, DELETE }) => (keep.has(storeFieldName) ? value : DELETE),
    },
  });
}
