import type { Priority } from './graphql/types';

/** Lowest to highest, the order the API's summary uses. */
export const PRIORITIES: readonly Priority[] = ['NONE', 'LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export const PRIORITY_LABEL: Record<Priority, string> = {
  NONE: 'None',
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

/**
 * One color per priority, as CSS variables defined in styles.css (exact Tailwind v4 values):
 * zinc-300 None, zinc-400 Low, amber-500 Medium, orange-500 High, red-600 Urgent. Always
 * shown with the priority's icon (PriorityIcon), so color is never the only cue. Used where
 * a color is set from code, such as the chart's gradient stops; the icons get theirs in CSS.
 */
export const PRIORITY_COLOR: Record<Priority, string> = {
  NONE: 'var(--priority-none)',
  LOW: 'var(--priority-low)',
  MEDIUM: 'var(--priority-medium)',
  HIGH: 'var(--priority-high)',
  URGENT: 'var(--priority-urgent)',
};
