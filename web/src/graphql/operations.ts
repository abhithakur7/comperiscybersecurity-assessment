/**
 * Every GraphQL operation the board sends. Each one is typed with the hand-written types in
 * types.ts, so `useQuery` returns typed data and checks its variables.
 */
import { gql, type TypedDocumentNode } from '@apollo/client';
import type {
  BoardData,
  BoardVars,
  ColumnTasksData,
  ColumnTasksVars,
  ViewerProjectsData,
} from './types';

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
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  }
`;
