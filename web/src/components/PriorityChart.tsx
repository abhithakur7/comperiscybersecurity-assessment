import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Priority, PriorityCount } from '../graphql/types';
import { PRIORITIES, PRIORITY_COLOR, PRIORITY_LABEL } from '../priority';
import { PriorityIcon } from './PriorityIcon';

const GRADIENT_ID = 'priority-share-gradient';

interface Row {
  priority: Priority;
  label: string;
  count: number;
}

const percent = (count: number, total: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

/** The hover tooltip: every priority's count and share, in the page's font (styles.css). */
function ShareTooltip({ active, rows, total }: { active: boolean; rows: Row[]; total: number }) {
  if (!active) return null;
  return (
    <div className="chart-tooltip">
      {rows.map((row) => (
        <div key={row.priority} className="chart-tooltip-row">
          <PriorityIcon priority={row.priority} size={12} />
          <span>{row.label}</span>
          <span className="chart-tooltip-value">
            {row.count} ({percent(row.count, total)}%)
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * Distribution by priority, for the summary strip: one horizontal bar filled with a smooth
 * gradient through the priority colors, None to Urgent, plus a legend with the counts.
 *
 * The gradient still encodes the data: each priority's color stop sits at the middle of that
 * priority's share of the bar (a priority with 34 of 157 tasks spans the first 21.7%, so its
 * stop is at 10.8%), and priorities with no tasks get no stop. The colors blend between
 * neighbors, so the legend carries the exact counts.
 */
export function PriorityChart({ byPriority }: { byPriority: PriorityCount[] }) {
  const rows: Row[] = PRIORITIES.map((priority) => ({
    priority,
    label: PRIORITY_LABEL[priority],
    count: byPriority.find((row) => row.priority === priority)?.count ?? 0,
  }));
  const total = rows.reduce((sum, row) => sum + row.count, 0);

  let start = 0;
  const stops = rows.flatMap((row) => {
    if (row.count === 0) return [];
    const share = row.count / total;
    const offset = start + share / 2;
    start += share;
    return [{ priority: row.priority, offset }];
  });

  return (
    <figure className="panel chart">
      <div className="chart-head">
        <figcaption className="stat-label">Tasks by priority</figcaption>
        <ul className="legend">
          {rows.map((row) => (
            <li key={row.priority}>
              <PriorityIcon priority={row.priority} size={12} />
              <span>{row.label}</span>
              <span className="legend-count">{row.count}</span>
            </li>
          ))}
        </ul>
      </div>
      {total === 0 ? (
        <p className="chart-empty">No tasks to chart.</p>
      ) : (
        <ResponsiveContainer width="100%" height={10}>
          <BarChart
            data={[{ name: 'Tasks', total }]}
            layout="vertical"
            margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
            barCategoryGap={0}
          >
            <defs>
              <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="1" y2="0">
                {stops.map((stop) => (
                  <stop key={stop.priority} offset={stop.offset} style={{ stopColor: PRIORITY_COLOR[stop.priority] }} />
                ))}
              </linearGradient>
            </defs>
            <XAxis type="number" domain={[0, total]} hide />
            <YAxis type="category" dataKey="name" hide />
            <Tooltip
              cursor={false}
              isAnimationActive={false}
              content={(props) => <ShareTooltip active={props.active} rows={rows} total={total} />}
            />
            <Bar dataKey="total" fill={`url(#${GRADIENT_ID})`} radius={5} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </figure>
  );
}
