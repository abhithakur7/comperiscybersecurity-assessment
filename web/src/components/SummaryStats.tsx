import type { BoardSummary } from '../graphql/types';

/** The headline numbers for the current filter. The priority split is in PriorityChart. */
export function SummaryStats({ summary }: { summary: BoardSummary }) {
  const overdueShare = summary.total > 0 ? Math.round((summary.overdue / summary.total) * 100) : 0;
  return (
    <>
      <div className="panel stat">
        <span className="stat-label">Total tasks</span>
        <span className="stat-value">{summary.total}</span>
      </div>
      <div className={`panel stat${summary.overdue > 0 ? ' stat--alert' : ''}`}>
        <span className="stat-label">Overdue</span>
        <span className="stat-value">{summary.overdue}</span>
        <span className="stat-note">{overdueShare}% of tasks</span>
      </div>
    </>
  );
}
