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
 * One color per priority, shared by the cards, the filter chips and the chart. Priority is
 * ordered, so the colors are one blue ramp, light to dark: darker means more urgent. Checked
 * as an ordinal ramp against the page background (#f4f4f5): lightness rises step by step,
 * neighbors stay distinguishable, and the lightest step clears 2:1.
 */
export const PRIORITY_COLOR: Record<Priority, string> = {
  NONE: '#6aabf1',
  LOW: '#338ced',
  MEDIUM: '#2370cd',
  HIGH: '#1757ac',
  URGENT: '#0e3d7e',
};
