/**
 * Hand-written TypeScript types for the operations in operations.ts. They mirror
 * api/schema.graphql, and each result type lists only the fields its operation selects.
 * (Apollo adds __typename to every selection. The types declare it, optionally, only where
 * an optimistic response has to write it, so the cache can tell which object it is.)
 */

export type Priority = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type StatusCategory = 'BACKLOG' | 'UNSTARTED' | 'STARTED' | 'COMPLETED' | 'CANCELED';
export type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

/** The API's `TaskFilter` input. An omitted field is unfiltered; an empty list matches nothing. */
export interface TaskFilter {
  statusIds?: string[];
  /** `null` in the list matches unassigned tasks. */
  assigneeIds?: (string | null)[];
  priorities?: Priority[];
  dueAfter?: string;
  dueBefore?: string;
  overdue?: boolean;
}

export interface UserRef {
  id: string;
  name: string;
}

export interface ProjectStatus {
  id: string;
  name: string;
  category: StatusCategory;
  color: string;
  position: number;
}

// --- ViewerProjects --------------------------------------------------------------

export interface ViewerProjectsData {
  viewer: {
    id: string;
    name: string;
    memberships: {
      role: Role;
      organization: { id: string; name: string; projects: { id: string; name: string }[] };
    }[];
  };
}

// --- Board -----------------------------------------------------------------------

export interface PriorityCount {
  priority: Priority;
  count: number;
}

export interface AssigneeCount {
  /** Null for unassigned tasks. */
  assignee: UserRef | null;
  count: number;
}

export interface BoardSummary {
  total: number;
  overdue: number;
  byStatus: { status: { id: string }; count: number }[];
  byPriority: PriorityCount[];
}

export interface BoardData {
  /** Null when the project doesn't exist or is in an organization the caller isn't in. */
  project: {
    id: string;
    name: string;
    statuses: ProjectStatus[];
    /** Counts for the current filter. */
    summary: BoardSummary;
    /** Unfiltered, for the assignee filter's options. */
    everyone: { byAssignee: AssigneeCount[] };
  } | null;
}

export interface BoardVars {
  projectId: string;
  filter: TaskFilter;
}

// --- ColumnTasks -----------------------------------------------------------------

export interface TaskCardFields {
  __typename?: 'Task';
  id: string;
  title: string;
  priority: Priority;
  /** Calendar date, YYYY-MM-DD. */
  dueDate: string | null;
  isOverdue: boolean;
  assignee: UserRef | null;
  labels: { id: string; name: string; color: string }[];
}

export interface ColumnTasksData {
  project: {
    id: string;
    tasks: {
      edges: { cursor: string; node: TaskCardFields }[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
  } | null;
}

export interface ColumnTasksVars {
  projectId: string;
  filter: TaskFilter;
  first: number;
  after?: string | null;
}

// --- Mutations -------------------------------------------------------------------

/** A card as the move and create mutations return it: the card fields plus its column. */
export type PlacedTask = TaskCardFields & { status: { __typename?: 'ProjectStatus'; id: string } };

export interface MoveTaskData {
  updateTask: PlacedTask;
}

export interface MoveTaskVars {
  id: string;
  statusId: string;
}

export interface RenameTaskData {
  updateTask: { __typename?: 'Task'; id: string; title: string };
}

export interface RenameTaskVars {
  id: string;
  title: string;
}

export interface CreateTaskData {
  createTask: PlacedTask;
}

export interface CreateTaskVars {
  projectId: string;
  statusId: string;
  title: string;
}

export interface DeleteTaskData {
  deleteTask: { __typename?: 'Task'; id: string; deletedAt: string | null };
}

export interface DeleteTaskVars {
  id: string;
}
