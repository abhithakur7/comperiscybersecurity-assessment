/**
 * Every GraphQL operation the board sends. Each one is typed with the hand-written types in
 * types.ts, so `useQuery` and `useMutation` return typed data and check their variables.
 */
import { gql, type TypedDocumentNode } from '@apollo/client';
import type {
  BoardData,
  BoardVars,
  ColumnTasksData,
  ColumnTasksVars,
  CreateTaskData,
  CreateTaskVars,
  DeleteTaskData,
  DeleteTaskVars,
  MoveTaskData,
  MoveTaskVars,
  RenameTaskData,
  RenameTaskVars,
  ViewerProjectsData,
} from './types';

/**
 * What a card shows. The column query and the mutations that put a card on the board
 * select the same fields, so a card written by a mutation looks like one loaded by a query.
 */
const CARD_FIELDS = gql`
  fragment CardFields on Task {
    id
    title
    priority
    dueDate
    isOverdue
    assignee {
      id
      name
    }
    labels {
      id
      name
      color
    }
  }
`;

/** The caller's organizations and their (unarchived) projects, for the project picker. */
export const VIEWER_PROJECTS: TypedDocumentNode<ViewerProjectsData, Record<string, never>> = gql`
  query ViewerProjects {
    viewer {
      id
      name
      memberships {
        role
        organization {
          id
          name
          projects {
            id
            name
          }
        }
      }
    }
  }
`;

/**
 * Everything on the board except the cards: the columns (statuses), the summary for the
 * current filter, and an unfiltered summary whose assignees fill the assignee filter.
 * Both summaries run as one request.
 */
export const BOARD: TypedDocumentNode<BoardData, BoardVars> = gql`
  query Board($projectId: ID!, $filter: TaskFilter) {
    project(id: $projectId) {
      id
      name
      statuses {
        id
        name
        category
        color
        position
      }
      summary: taskSummary(filter: $filter) {
        total
        overdue
        byStatus {
          status {
            id
          }
          count
        }
        byPriority {
          priority
          count
        }
      }
      everyone: taskSummary {
        byAssignee {
          assignee {
            id
            name
          }
          count
        }
      }
    }
  }
`;

/**
 * One page of one column's cards. The column's filter is the board filter plus its status;
 * the cache merges the pages (apollo.ts), so "Load more" only asks for the next page.
 */
export const COLUMN_TASKS: TypedDocumentNode<ColumnTasksData, ColumnTasksVars> = gql`
  query ColumnTasks($projectId: ID!, $filter: TaskFilter, $first: Int!, $after: String) {
    project(id: $projectId) {
      id
      tasks(filter: $filter, first: $first, after: $after) {
        edges {
          cursor
          node {
            ...CardFields
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  }
  ${CARD_FIELDS}
`;

// --- Mutations (beyond the brief: docs/ASSUMPTIONS.md #11) ---------------------------------

/** Drag to another column: updateTask with only statusId (Part 1 has no moveTask). */
export const MOVE_TASK: TypedDocumentNode<MoveTaskData, MoveTaskVars> = gql`
  mutation MoveTask($id: ID!, $statusId: ID!) {
    updateTask(id: $id, input: { statusId: $statusId }) {
      ...CardFields
      status {
        id
      }
    }
  }
  ${CARD_FIELDS}
`;

/** Edit from the card menu: the title only. */
export const RENAME_TASK: TypedDocumentNode<RenameTaskData, RenameTaskVars> = gql`
  mutation RenameTask($id: ID!, $title: String!) {
    updateTask(id: $id, input: { title: $title }) {
      id
      title
    }
  }
`;

/** Add task at the top of a column: a title, in that column. The API fills in the rest. */
export const CREATE_TASK: TypedDocumentNode<CreateTaskData, CreateTaskVars> = gql`
  mutation CreateTask($projectId: ID!, $statusId: ID!, $title: String!) {
    createTask(input: { projectId: $projectId, statusId: $statusId, title: $title }) {
      ...CardFields
      status {
        id
      }
    }
  }
  ${CARD_FIELDS}
`;

/** Delete from the card menu: a soft delete. */
export const DELETE_TASK: TypedDocumentNode<DeleteTaskData, DeleteTaskVars> = gql`
  mutation DeleteTask($id: ID!) {
    deleteTask(id: $id) {
      id
      deletedAt
    }
  }
`;
