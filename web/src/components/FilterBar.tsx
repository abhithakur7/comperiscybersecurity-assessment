import { CaretDown } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { isFiltered, NO_FILTER, type BoardFilter } from '../boardFilter';
import type { AssigneeCount, Priority } from '../graphql/types';
import { PRIORITIES, PRIORITY_LABEL } from '../priority';
import { PriorityIcon } from './PriorityIcon';

// <select> values must be strings, so "anyone" and "unassigned" get reserved values that
// can't collide with a user id (a UUID).
const ANYONE = '';
const UNASSIGNED = '__unassigned__';

/**
 * Filters for the whole board: the stats, the chart and every column use the same filter.
 * A controlled component: the filter lives in TaskBoard, and every change goes through
 * `onChange`.
 */
export function FilterBar({ value, onChange, assignees }: {
  value: BoardFilter;
  onChange: (next: BoardFilter) => void;
  /** Everyone with a task in the project (plus null for unassigned tasks). */
  assignees: AssigneeCount[];
}) {
  const people = useMemo(
    () =>
      assignees
        .flatMap(({ assignee }) => (assignee ? [assignee] : []))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [assignees],
  );
  const hasUnassigned = assignees.some(({ assignee }) => assignee === null);

  const togglePriority = (priority: Priority) => {
    const priorities = value.priorities.includes(priority)
      ? value.priorities.filter((p) => p !== priority)
      : [...value.priorities, priority];
    onChange({ ...value, priorities });
  };

  const assigneeValue =
    value.assigneeId === undefined ? ANYONE : value.assigneeId === null ? UNASSIGNED : value.assigneeId;
  const setAssignee = (selected: string) => {
    const assigneeId = selected === ANYONE ? undefined : selected === UNASSIGNED ? null : selected;
    onChange({ ...value, assigneeId });
  };

  return (
    <div className="filter-bar" role="group" aria-label="Filters">
      <fieldset className="chips">
        <legend>Priority</legend>
        {/* Highest first, the order people scan for. */}
        {[...PRIORITIES].reverse().map((priority) => (
          <button
            key={priority}
            type="button"
            className="chip"
            aria-pressed={value.priorities.includes(priority)}
            onClick={() => togglePriority(priority)}
          >
            <PriorityIcon priority={priority} />
            {PRIORITY_LABEL[priority]}
          </button>
        ))}
      </fieldset>

      <label className="field">
        Assignee
        <span className="select">
          <select value={assigneeValue} onChange={(e) => setAssignee(e.target.value)}>
            <option value={ANYONE}>Anyone</option>
            {hasUnassigned && <option value={UNASSIGNED}>Unassigned</option>}
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
          <CaretDown className="select-chevron" size={12} weight="bold" aria-hidden />
        </span>
      </label>

      <label className="field field--inline">
        <input
          type="checkbox"
          checked={value.overdueOnly}
          onChange={(e) => onChange({ ...value, overdueOnly: e.target.checked })}
        />
        Overdue only
      </label>

      <button type="button" className="link-button" onClick={() => onChange(NO_FILTER)} disabled={!isFiltered(value)}>
        Clear filters
      </button>
    </div>
  );
}
