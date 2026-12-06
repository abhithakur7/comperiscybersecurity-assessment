import { NetworkStatus, type ErrorLike } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useMemo, useState } from 'react';
import { COLUMN_TASKS } from '../graphql/operations';
import type { ProjectStatus, TaskFilter } from '../graphql/types';
import { CardSkeletons, ErrorState } from './states';
import { TaskCard } from './TaskCard';

const PAGE_SIZE = 20;

/**
 * One status column. It loads its own cards, a page at a time, so a big column doesn't
 * hold up the others and the board never asks for a whole project's tasks at once.
 * `count` comes from the board's summary for the same filter, so the header shows the
 * column's full size before all of its pages have loaded.
 */
export function BoardColumn({ projectId, status, filter, count }: {
  projectId: string;
  status: ProjectStatus;
  filter: TaskFilter;
  count: number;
}) {
  // Memoized so the query variables keep their identity between renders.
  const columnFilter = useMemo(() => ({ ...filter, statusIds: [status.id] }), [filter, status.id]);
  const { data, error, refetch, fetchMore, networkStatus } = useQuery(COLUMN_TASKS, {
    variables: { projectId, filter: columnFilter, first: PAGE_SIZE },
  });
  // A failed "Load more" keeps the cards already shown, so it gets its own error.
  const [moreError, setMoreError] = useState<ErrorLike | null>(null);

  const tasks = data?.project?.tasks;
  const loadingMore = networkStatus === NetworkStatus.fetchMore;
  const shown = tasks?.edges.length ?? 0;

  const loadMore = () => {
    if (!tasks?.pageInfo.endCursor) return;
    setMoreError(null);
    // The cache appends the new page to this column's list (relayStylePagination, apollo.ts).
    fetchMore({ variables: { after: tasks.pageInfo.endCursor } }).catch(setMoreError);
  };

  const headingId = `column-${status.id}`;
  return (
    <section className="column" aria-labelledby={headingId}>
      <header className="column-header">
        {/* Muted for every status except completed ones; the color is set in CSS by category. */}
        <span className="dot" data-category={status.category} aria-hidden="true" />
        <h2 id={headingId}>{status.name}</h2>
        <span className="count" aria-label={`${count} tasks`}>{count}</span>
      </header>

      <div className="column-body">
        {error && !tasks ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : !tasks ? (
          <CardSkeletons count={Math.min(Math.max(count, 1), 3)} />
        ) : shown === 0 ? (
          <p className="column-empty">No tasks</p>
        ) : (
          <ul className="cards">
            {tasks.edges.map(({ node }) => (
              <li key={node.id}>
                <TaskCard task={node} />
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
