import { NetworkStatus, type ErrorLike } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useDroppable } from '@dnd-kit/core';
import { useMemo, useState } from 'react';
import { useBoardActions } from '../boardActions';
import { columnFilter } from '../boardFilter';
import { COLUMN_TASKS } from '../graphql/operations';
import type { ProjectStatus, TaskCardFields, TaskFilter } from '../graphql/types';
import { COLUMN_PAGE_SIZE } from '../taskCache';
import { AddTask } from './AddTask';
import { BoardCard, type DragData } from './BoardCard';
import { CardSkeletons, ErrorState } from './states';

/** A card pinned to the top of a column comes again when its own page loads (taskCache.ts). */
function uniqueById(tasks: TaskCardFields[]): TaskCardFields[] {
  const seen = new Set<string>();
  return tasks.filter((task) => {
    if (seen.has(task.id)) return false;
    seen.add(task.id);
    return true;
  });
}

/**
 * One status column. It loads its own cards, a page at a time, so a big column doesn't
 * hold up the others and the board never asks for a whole project's tasks at once.
 * `count` comes from the board's summary for the same filter, so the header shows the
 * column's full size before all of its pages have loaded.
 *
 * For people who can edit, it is also where cards are dropped (Lanes.tsx), and it starts
 * with an "Add task" field.
 */
export function BoardColumn({
  projectId,
  status,
  filter,
  count,
}: {
  projectId: string;
  status: ProjectStatus;
  filter: TaskFilter;
  count: number;
}) {
  const { canEdit } = useBoardActions();
  // Memoized so the query variables keep their identity between renders.
  const variables = useMemo(
    () => ({ projectId, filter: columnFilter(filter, status.id), first: COLUMN_PAGE_SIZE }),
    [projectId, filter, status.id],
  );
  const { data, error, refetch, fetchMore, networkStatus } = useQuery(COLUMN_TASKS, { variables });
  // Highlighted while a card from another column is over it.
  const { setNodeRef, isOver, active } = useDroppable({
    id: status.id,
    data: { name: status.name },
    disabled: !canEdit,
  });
  const isDropTarget = isOver && (active?.data.current as DragData | undefined)?.statusId !== status.id;
  // A failed "Load more" keeps the cards already shown, so it gets its own error.
  const [moreError, setMoreError] = useState<ErrorLike | null>(null);

  const tasks = data?.project?.tasks;
  const cards = useMemo(() => uniqueById(tasks?.edges.map((edge) => edge.node) ?? []), [tasks]);
  const loadingMore = networkStatus === NetworkStatus.fetchMore;
  const shown = cards.length;

  const loadMore = () => {
    if (!tasks?.pageInfo.endCursor) return;
    setMoreError(null);
    // The cache appends the new page to this column's list (relayStylePagination, apollo.ts).
    fetchMore({ variables: { after: tasks.pageInfo.endCursor } }).catch(setMoreError);
  };

  const headingId = `column-${status.id}`;
  return (
    <section ref={setNodeRef} className={`column${isDropTarget ? ' is-drop-target' : ''}`} aria-labelledby={headingId}>
      <header className="column-header">
        {/* Muted for every status except completed ones; the color is set in CSS by category. */}
        <span className="dot" data-category={status.category} aria-hidden="true" />
        <h2 id={headingId}>{status.name}</h2>
        <span className="count" aria-label={`${count} tasks`}>
          {count}
        </span>
      </header>

      <div className="column-body">
        {canEdit && <AddTask statusId={status.id} statusName={status.name} />}
        {error && !tasks ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : !tasks ? (
          <CardSkeletons count={Math.min(Math.max(count, 1), 3)} />
        ) : shown === 0 ? (
          <p className="column-empty">No tasks</p>
        ) : (
          <ul className="cards">
            {cards.map((task) => (
              <li key={task.id}>
                <BoardCard task={task} statusId={status.id} />
              </li>
            ))}
          </ul>
        )}

        {moreError && <ErrorState compact error={moreError} onRetry={loadMore} />}
        {tasks?.pageInfo.hasNextPage && !moreError && (
          <button type="button" className="load-more" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : `Load more (${Math.max(count - shown, 0)} left)`}
          </button>
        )}
      </div>
    </section>
  );
}
