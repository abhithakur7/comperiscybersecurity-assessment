import { useQuery } from '@apollo/client/react';
import { useMemo, useState, type ReactNode } from 'react';
import { isFiltered, NO_FILTER, toTaskFilter, type BoardFilter } from '../boardFilter';
import { BOARD } from '../graphql/operations';
import { BoardColumn } from './BoardColumn';
import { FilterBar } from './FilterBar';
import { PriorityChart } from './PriorityChart';
import { BoardSkeleton, EmptyState, ErrorState } from './states';
import { SummaryStats } from './SummaryStats';

/**
 * The Task Board for one project: filters, summary stats, a priority chart, and a Kanban
 * column for each of the project's statuses.
 *
 * State: the filter is the only state here. Everything the server knows (columns, counts,
 * cards) lives in Apollo's cache and is read through queries. The board query below fetches
 * the columns and counts; each column queries its own cards with the same filter, so the
 * counts and the cards always describe the same tasks.
 */
export function TaskBoard({ projectId }: { projectId: string }) {
  const [filter, setFilter] = useState<BoardFilter>(NO_FILTER);
  // Memoized: a new object on every render would look like new query variables.
  const taskFilter = useMemo(() => toTaskFilter(filter), [filter]);

  const { data, previousData, loading, error, refetch } = useQuery(BOARD, {
    variables: { projectId, filter: taskFilter },
  });
  // While a new filter loads, keep showing the previous answer instead of a skeleton.
  const board = data ?? previousData;
  const project = board?.project;

  let content: ReactNode;
  if (error) {
    content = <ErrorState error={error} onRetry={() => void refetch()} />;
  } else if (!board) {
    content = <BoardSkeleton />;
  } else if (!project) {
    // The API answers null for a project in another organization, the same as for one that
    // doesn't exist, so the board can't (and shouldn't) tell the two apart.
    content = (
      <EmptyState title="Project not found">
        <p>It doesn't exist, or it belongs to an organization you're not a member of.</p>
      </EmptyState>
    );
  } else {
    const { statuses, summary } = project;
    const countByStatus = new Map(summary.byStatus.map(({ status, count }) => [status.id, count]));
    content = (
      <>
        <section className={`stats-row${loading ? ' is-stale' : ''}`} aria-label="Summary">
          <SummaryStats summary={summary} />
          <PriorityChart byPriority={summary.byPriority} />
        </section>

        {summary.total === 0 ? (
          isFiltered(filter) ? (
            <EmptyState title="No tasks match these filters">
              <button type="button" onClick={() => setFilter(NO_FILTER)}>
                Clear filters
              </button>
            </EmptyState>
          ) : (
            <EmptyState title="No tasks yet">
              <p>This project has no tasks.</p>
            </EmptyState>
          )
        ) : (
          <div className="columns">
            {statuses.map((status) => (
              <BoardColumn
                key={status.id}
                projectId={projectId}
                status={status}
                filter={taskFilter}
                count={countByStatus.get(status.id) ?? 0}
              />
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="board" aria-busy={loading}>
      {/* Hidden only when the project itself is missing; on an error it stays, so a
          filter can still be cleared. */}
      {(project || !board) && (
        <FilterBar value={filter} onChange={setFilter} assignees={project?.everyone.byAssignee ?? []} />
      )}
      {content}
    </div>
  );
}
