import type { CSSProperties } from 'react';
import type { TaskCardFields } from '../graphql/types';
import { PRIORITY_COLOR, PRIORITY_LABEL } from '../priority';

// dueDate is a calendar date with no time zone. Formatting it in UTC keeps it on the same
// day for every viewer.
const dueFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const formatDue = (date: string) => dueFormat.format(new Date(`${date}T00:00:00Z`));

/**
 * One task on the board. Whether it's overdue comes from the API (`isOverdue`), which
 * decides it in the organization's time zone, so the card does no date arithmetic.
 */
export function TaskCard({ task }: { task: TaskCardFields }) {
  return (
    <article className={`card${task.isOverdue ? ' card--overdue' : ''}`}>
      <h3 className="card-title">{task.title}</h3>
      <div className="card-meta">
        <span className="priority" title={`Priority: ${PRIORITY_LABEL[task.priority]}`}>
          <span className="dot" style={{ background: PRIORITY_COLOR[task.priority] }} aria-hidden="true" />
          {PRIORITY_LABEL[task.priority]}
        </span>
        {task.dueDate && (
          <time dateTime={task.dueDate} className="due">
            Due {formatDue(task.dueDate)}
          </time>
        )}
        {task.isOverdue && <span className="badge badge--overdue">Overdue</span>}
      </div>
      {task.labels.length > 0 && (
        <ul className="labels" aria-label="Labels">
          {task.labels.map((label) => (
            <li key={label.id} className="label" style={{ '--swatch': label.color } as CSSProperties}>
              {label.name}
            </li>
          ))}
        </ul>
      )}
      <div className={`assignee${task.assignee ? '' : ' assignee--none'}`}>
        {task.assignee?.name ?? 'Unassigned'}
      </div>
    </article>
  );
}
