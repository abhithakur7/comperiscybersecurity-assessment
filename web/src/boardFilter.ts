import type { Priority, TaskFilter } from './graphql/types';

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

/** Leaves out every condition that isn't set, so the API applies no filter for it. */
export function toTaskFilter(filter: BoardFilter): TaskFilter {
  const taskFilter: TaskFilter = {};
  if (filter.priorities.length > 0) taskFilter.priorities = filter.priorities;
  if (filter.assigneeId !== undefined) taskFilter.assigneeIds = [filter.assigneeId];
  if (filter.overdueOnly) taskFilter.overdue = true;
  return taskFilter;
}
