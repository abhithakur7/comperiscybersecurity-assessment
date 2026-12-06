import { NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useMemo, useState, type ReactNode } from 'react';
import { BoardActionsContext, useBoardActionsFor, type Notice } from '../boardActions';
import { isFiltered, NO_FILTER, toTaskFilter, type BoardFilter } from '../boardFilter';
import { BOARD } from '../graphql/operations';
import type { ProjectStatus } from '../graphql/types';
import { FilterBar } from './FilterBar';
import { Lanes } from './Lanes';
import { PriorityChart } from './PriorityChart';
import { BoardSkeleton, EmptyState, ErrorState, NoticeBanner } from './states';
import { SummaryStats } from './SummaryStats';

const NO_STATUSES: ProjectStatus[] = [];

/**
 * The Task Board for one project: filters, summary stats, a priority chart, and a Kanban
 * column for each of the project's statuses.
 *
 * State: the filter is the only board state here, plus the notice about the last action.
 * Everything the server knows (columns, counts, cards) lives in Apollo's cache and is read
 * through queries. The board query below fetches the columns and counts; each column
 * queries its own cards with the same filter, so the counts and the cards always describe
 * the same tasks. Changes (beyond the brief) go through the actions in boardActions.tsx,
 * which edit that same cache; viewers (`canEdit` false) get none.
 */
export function TaskBoard({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const [filter, setFilter] = useState<BoardFilter>(NO_FILTER);
  // Memoized: a new object on every render would look like new query variables.
  const taskFilter = useMemo(() => toTaskFilter(filter), [filter]);
  const [notice, setNotice] = useState<Notice | null>(null);

  const { data, previousData, loading, networkStatus, error, refetch } = useQuery(BOARD, {
    variables: { projectId, filter: taskFilter },
  });
  // While a new filter loads, keep showing the previous answer instead of a skeleton.
  const board = data ?? previousData;
  const project = board?.project;
  const actions = useBoardActionsFor({
    canEdit,
    projectId,
    filter: taskFilter,
    boardFilter: filter,
    statuses: project?.statuses ?? NO_STATUSES,
    refetchBoard: refetch,
    notify: setNotice,
  });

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
        {/* Dimmed while a new filter loads, not during the refetch after a change. */}
        <section
          className={`stats-row${networkStatus === NetworkStatus.setVariables ? ' is-stale' : ''}`}
          aria-label="Summary"
        >
          <SummaryStats summary={summary} />
          <PriorityChart byPriority={summary.byPriority} />
        </section>

        {notice && <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />}

        {/* An empty project still shows its columns to people who can add a task. */}
        {summary.total === 0 && !(canEdit && !isFiltered(filter)) ? (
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
          <BoardActionsContext value={actions}>
            <Lanes projectId={projectId} statuses={statuses} filter={taskFilter} countByStatus={countByStatus} />
          </BoardActionsContext>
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
