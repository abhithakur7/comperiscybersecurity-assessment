import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PriorityCount } from '../graphql/types';
import { PRIORITIES, PRIORITY_COLOR, PRIORITY_LABEL } from '../priority';

/**
 * Distribution by priority: a bar per priority, None to Urgent, with its count on top.
 * The API returns every priority, including those with 0 tasks, so the bars never shift.
 */
export function PriorityChart({ byPriority }: { byPriority: PriorityCount[] }) {
  const data = PRIORITIES.map((priority) => ({
    priority,
    label: PRIORITY_LABEL[priority],
    count: byPriority.find((row) => row.priority === priority)?.count ?? 0,
  }));
  const total = data.reduce((sum, row) => sum + row.count, 0);

  return (
    <figure className="panel chart">
      <figcaption className="stat-label">Tasks by priority</figcaption>
      {total === 0 ? (
        <p className="chart-empty">No tasks to chart.</p>
      ) : (
        <ResponsiveContainer width="100%" height={170}>
          <BarChart data={data} margin={{ top: 18, right: 4, bottom: 0, left: -20 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="label" tickLine={false} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: 'rgba(0, 0, 0, 0.04)' }} />
            <Bar dataKey="count" name="Tasks" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {data.map((row) => (
                <Cell key={row.priority} fill={PRIORITY_COLOR[row.priority]} />
              ))}
              <LabelList dataKey="count" position="top" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </figure>
  );
}
