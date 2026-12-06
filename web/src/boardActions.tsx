/**
 * What the board can do to tasks: move, add, rename and delete (beyond the brief:
 * docs/ASSUMPTIONS.md #11). TaskBoard creates the actions for its project and filter and
 * provides them through context, so a column or card calls them without every level in
 * between passing them on.
 *
 * - Move, rename and delete are optimistic: the change shows at once, and if the API
 *   refuses it, Apollo drops the guess and the card goes back.
 * - Add waits for the API, which picks the new task's priority (the organization's
 *   default); the board can't know it in advance.
 * - After a move, add or delete, the board's summary is fetched again for the numbers
 *   the cache edits don't cover (overdue and the priority chart), and lists cached for
 *   other filters are dropped (taskCache.ts).
 * - A card that no longer matches the filter (or a new one that doesn't) leaves the board,
 *   with a notice saying so, so the cards and the counts keep describing the same tasks.
 */
import type { ErrorLike, InMemoryCache } from '@apollo/client';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { createContext, useContext, useMemo } from 'react';
import { matchesFilter, type BoardFilter } from './boardFilter';
import { describeError } from './components/states';
import { CREATE_TASK, DELETE_TASK, MOVE_TASK, RENAME_TASK } from './graphql/operations';
import type { ProjectStatus, TaskCardFields, TaskFilter } from './graphql/types';
import { adjustCounts, dropOtherFilters, pinToColumn, removeFromColumn } from './taskCache';

export interface BoardActions {
  /** False for viewers: the board then offers no way to change anything. */
  canEdit: boolean;
  move(task: TaskCardFields, from: string, to: string): void;
  /** Resolves to true once the task exists, so the form can clear its field. */
  create(statusId: string, title: string): Promise<boolean>;
  rename(task: TaskCardFields, title: string): void;
  remove(task: TaskCardFields, statusId: string): void;
}

/** A message above the lanes about the last action: it failed, or its card is filtered out. */
export type Notice = { kind: 'error' | 'info'; title: string; detail?: string };

const READ_ONLY: BoardActions = {
  canEdit: false,
  move() {},
  create: async () => false,
  rename() {},
  remove() {},
};

export const BoardActionsContext = createContext<BoardActions>(READ_ONLY);
export const useBoardActions = () => useContext(BoardActionsContext);

/** Statuses in these categories are finished, so a task in one is never overdue. */
const FINISHED = new Set(['COMPLETED', 'CANCELED']);

export function useBoardActionsFor({
  canEdit,
  projectId,
  filter,
  boardFilter,
  statuses,
  refetchBoard,
  notify,
}: {
  canEdit: boolean;
  projectId: string;
  /** The filter the columns and the summary are queried with. */
  filter: TaskFilter;
  /** The same filter as the filter bar holds it, for matchesFilter. */
  boardFilter: BoardFilter;
  statuses: readonly ProjectStatus[];
  refetchBoard: () => Promise<unknown>;
  notify: (notice: Notice) => void;
}): BoardActions {
  const client = useApolloClient();
  const [moveTask] = useMutation(MOVE_TASK);
  const [createTask] = useMutation(CREATE_TASK);
  const [renameTask] = useMutation(RENAME_TASK);
  const [deleteTask] = useMutation(DELETE_TASK);

  return useMemo(() => {
    if (!canEdit) return READ_ONLY;
    const scope = { projectId, filter };

    // After a move, add or delete. A failed refetch shows as the board's own error state.
    const settle = () => {
      dropOtherFilters(
        client.cache as InMemoryCache,
        scope,
        statuses.map((status) => status.id),
      );
      refetchBoard().catch(() => {});
    };
    const failed = (title: string) => (error: unknown) => {
      const { title: what, detail } = describeError(error as ErrorLike);
      notify({ kind: 'error', title, detail: `${what}. ${detail}` });
    };
    const filteredOut = (title: string) =>
      notify({ kind: 'info', title, detail: 'It doesn’t match the current filters, so it isn’t shown.' });

    return {
      canEdit: true,

      move(task, from, to) {
        if (from === to) return;
        // The API decides isOverdue. The guess only knows that a finished task isn't overdue.
        const target = statuses.find((status) => status.id === to);
        const isOverdue = target && FINISHED.has(target.category) ? false : task.isOverdue;
        moveTask({
          variables: { id: task.id, statusId: to },
          optimisticResponse: {
            updateTask: { ...task, __typename: 'Task', isOverdue, status: { __typename: 'ProjectStatus', id: to } },
          },
          update(cache, { data }) {
            const moved = data?.updateTask;
            if (!moved) return;
            removeFromColumn(cache, scope, from, moved.id);
            const shown = matchesFilter(moved, boardFilter);
            if (shown) pinToColumn(cache, scope, to, moved);
            adjustCounts(cache, scope, shown ? { [from]: -1, [to]: 1 } : { [from]: -1 });
          },
        }).then(
          ({ data }) => {
            settle();
            if (data && !matchesFilter(data.updateTask, boardFilter)) {
              filteredOut(`Moved “${task.title}” to ${target?.name ?? 'another column'}`);
            }
          },
          failed(`Couldn’t move “${task.title}”`),
        );
      },

      async create(statusId, title) {
        try {
          const { data } = await createTask({
            variables: { projectId, statusId, title },
            update(cache, { data }) {
              const created = data?.createTask;
              if (!created || !matchesFilter(created, boardFilter)) return;
              pinToColumn(cache, scope, statusId, created);
              adjustCounts(cache, scope, { [statusId]: 1 });
            },
          });
          settle();
          if (data && !matchesFilter(data.createTask, boardFilter)) filteredOut(`Added “${data.createTask.title}”`);
          return true;
        } catch (error) {
          failed(`Couldn’t add “${title}”`)(error);
          return false;
        }
      },

      rename(task, title) {
        const next = title.trim();
        if (!next || next === task.title) return;
        // The card's title is a field of the cached Task, so every list showing it updates.
        renameTask({
          variables: { id: task.id, title: next },
          optimisticResponse: { updateTask: { __typename: 'Task', id: task.id, title: next } },
        }).catch(failed(`Couldn’t rename “${task.title}”`));
      },

      remove(task, statusId) {
        deleteTask({
          variables: { id: task.id },
          optimisticResponse: { deleteTask: { __typename: 'Task', id: task.id, deletedAt: new Date().toISOString() } },
          update(cache) {
            removeFromColumn(cache, scope, statusId, task.id);
            adjustCounts(cache, scope, { [statusId]: -1 });
          },
        }).then(settle, failed(`Couldn’t delete “${task.title}”`));
      },
    };
  }, [
    canEdit,
    projectId,
    filter,
    boardFilter,
    statuses,
    client,
    refetchBoard,
    notify,
    moveTask,
    createTask,
    renameTask,
    deleteTask,
  ]);
}
