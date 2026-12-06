import {
  CellSignalHigh,
  CellSignalLow,
  CellSignalMedium,
  DotsThree,
  WarningOctagon,
  type Icon,
  type IconProps,
} from '@phosphor-icons/react';
import type { Priority } from '../graphql/types';

/**
 * Signal bars rise from Low to High; None is three dots (no signal at all), so it never looks
 * like Low, which shares its grey; Urgent switches to a warning sign.
 */
const ICONS: Record<Priority, Icon> = {
  NONE: DotsThree,
  LOW: CellSignalLow,
  MEDIUM: CellSignalMedium,
  HIGH: CellSignalHigh,
  URGENT: WarningOctagon,
};

/**
 * A priority's icon in its color: the same mark on cards, filter chips and the chart legend.
 * The color comes from CSS (`.priority-icon[data-priority]` in styles.css).
 * Pass `alt` where the icon stands alone (it becomes the SVG's title); next to a visible
 * label, leave it out and the icon is hidden from screen readers.
 */
export function PriorityIcon({ priority, size = 14, alt, ...rest }: { priority: Priority } & IconProps) {
  const Glyph = ICONS[priority];
  return (
    <Glyph
      size={size}
      // Duotone draws the full signal ladder faintly behind the active bars, so Low reads as
      // a ladder at 14px; None's dots and the warning sign are solid.
      weight={priority === 'URGENT' ? 'fill' : priority === 'NONE' ? 'bold' : 'duotone'}
      data-priority={priority}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      className="priority-icon"
      {...rest}
    />
  );
}
