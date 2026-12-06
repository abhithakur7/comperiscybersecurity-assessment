import { CalendarBlank } from '@phosphor-icons/react';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import type { TaskCardFields, UserRef } from '../graphql/types';
import { PRIORITY_LABEL } from '../priority';
import { PriorityIcon } from './PriorityIcon';

// dueDate is a calendar date with no time zone. Formatting it in UTC keeps it on the same
// day for every viewer.
const dueFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const formatDue = (date: string) => dueFormat.format(new Date(`${date}T00:00:00Z`));

/** "Ada Okafor" -> "AO", for the avatar. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

/** The assignee as initials; the full name is the hover title and the accessible name. */
function Avatar({ user }: { user: UserRef | null }) {
  if (!user) return <span className="avatar avatar--none" role="img" aria-label="Unassigned" title="Unassigned" />;
  return (
    <span className="avatar" role="img" aria-label={user.name} title={user.name}>
      {initials(user.name)}
    </span>
  );
}

/**
 * One task on the board, in two rows: priority and title, then due date, labels and
 * assignee. Whether it's overdue comes from the API (`isOverdue`), which decides it in the
 * organization's time zone, so the card does no date arithmetic. Its status is the lane it
 * sits in, so the card doesn't repeat it.
 *
 * The card itself only shows a task. BoardCard makes it draggable (`ref` and `dragProps`)
 * and swaps the title for a field while it is renamed (`titleEditor`).
 */
export function TaskCard({
  task,
  ref,
  dragProps,
  titleEditor,
  overlay = false,
}: {
  task: TaskCardFields;
  ref?: Ref<HTMLElement>;
  /** dnd-kit's attributes and listeners, when the card can be dragged. */
  dragProps?: HTMLAttributes<HTMLElement>;
  /** Shown instead of the title while it is being edited. */
  titleEditor?: ReactNode;
  /** The copy that follows the pointer while the card is dragged. */
  overlay?: boolean;
}) {
  const labels = task.labels.map((label) => label.name).join(', ');
  return (
    <article ref={ref} className={`card${overlay ? ' card--overlay' : ''}`} data-task-id={task.id} {...dragProps}>
      <div className="card-head">
        <PriorityIcon priority={task.priority} alt={`${PRIORITY_LABEL[task.priority]} priority`} />
        {titleEditor ?? <h3 className="card-title">{task.title}</h3>}
      </div>
      <div className="card-meta">
        {task.dueDate && (
          <time dateTime={task.dueDate} className="due">
            <CalendarBlank size={12} weight="bold" aria-hidden />
            <span className="visually-hidden">Due </span>
            {formatDue(task.dueDate)}
          </time>
        )}
        {task.isOverdue && <span className="overdue">Overdue</span>}
        {labels && (
          <span className="labels" title={labels}>
            <span className="visually-hidden">Labels: </span>
            {labels}
          </span>
        )}
        <Avatar user={task.assignee} />
      </div>
    </article>
  );
}
