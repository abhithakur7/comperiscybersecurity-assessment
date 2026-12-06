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

/** One color per priority, shared by the cards, the filter chips and the chart. */
export const PRIORITY_COLOR: Record<Priority, string> = {
  NONE: '#a1a1aa',
  LOW: '#38bdf8',
  MEDIUM: '#facc15',
  HIGH: '#fb923c',
  URGENT: '#ef4444',
};
