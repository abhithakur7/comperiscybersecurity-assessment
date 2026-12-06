import type { Priority, TaskCardFields, TaskFilter } from './graphql/types';

/**
 * What the filter bar edits. It is kept separate from the API's TaskFilter because the
 * two treat "nothing selected" differently: here it means "any", while the API reads an
 * empty list as "match nothing". toTaskFilter converts one into the other.
 */
export interface BoardFilter {
  /** Empty: any priority. */
  priorities: Priority[];
  /** undefined: anyone; null: unassigned tasks only; otherwise a user id. */
  assigneeId?: string | null;
  overdueOnly: boolean;
}

export const NO_FILTER: BoardFilter = { priorities: [], overdueOnly: false };

export function isFiltered(filter: BoardFilter): boolean {
  return filter.priorities.length > 0 || filter.assigneeId !== undefined || filter.overdueOnly;
}

/**
 * Whether a card belongs on the board under this filter, decided the way the API decides
 * it. A card a mutation puts on the board is shown only if it does, so the cards and the
 * counts keep describing the same tasks.
 */
export function matchesFilter(task: TaskCardFields, filter: BoardFilter): boolean {
  if (filter.priorities.length > 0 && !filter.priorities.includes(task.priority)) return false;
  if (filter.assigneeId !== undefined && (task.assignee?.id ?? null) !== filter.assigneeId) return false;
  if (filter.overdueOnly && !task.isOverdue) return false;
  return true;
}

/**
 * One column's filter: the board's, narrowed to the column's status. BoardColumn queries
 * with it, and the cache edits in taskCache.ts find that column's list with it.
 */
export const columnFilter = (filter: TaskFilter, statusId: string): TaskFilter => ({
  ...filter,
  statusIds: [statusId],
});

/** Leaves out every condition that isn't set, so the API applies no filter for it. */
export function toTaskFilter(filter: BoardFilter): TaskFilter {
  const taskFilter: TaskFilter = {};
  if (filter.priorities.length > 0) taskFilter.priorities = filter.priorities;
  if (filter.assigneeId !== undefined) taskFilter.assigneeIds = [filter.assigneeId];
  if (filter.overdueOnly) taskFilter.overdue = true;
  return taskFilter;
}
