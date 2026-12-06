import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PriorityCount } from '../graphql/types';
import { PRIORITIES, PRIORITY_COLOR, PRIORITY_LABEL } from '../priority';

// SVG attributes can't read CSS variables, so the chart's colors and fonts mirror the
// tokens in styles.css. Text uses the text colors, never the bar colors.
const INK = '#18181b';
const INK_MUTED = '#63636b';
const HAIRLINE = '#e4e4e7';
const HAIRLINE_STRONG = '#d4d4d8';
const SANS = "'Geist Variable', system-ui, sans-serif";
const MONO = "'Geist Mono Variable', ui-monospace, monospace";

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
          <BarChart data={data} margin={{ top: 20, right: 4, bottom: 0, left: -24 }}>
            <CartesianGrid vertical={false} stroke={HAIRLINE} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: HAIRLINE_STRONG }}
              tick={{ fill: INK_MUTED, fontSize: 12, fontFamily: SANS }}
              tickMargin={6}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fill: INK_MUTED, fontSize: 11, fontFamily: MONO }}
            />
            <Tooltip
              cursor={{ fill: 'rgb(24 24 27 / 0.04)' }}
              contentStyle={{
                background: '#fcfcfc',
                border: `1px solid ${HAIRLINE}`,
                borderRadius: 8,
                boxShadow: '0 4px 12px rgb(24 24 27 / 0.08)',
                fontFamily: SANS,
                fontSize: 12,
              }}
              labelStyle={{ color: INK, fontWeight: 600 }}
              itemStyle={{ color: INK_MUTED, fontFamily: MONO }}
            />
            <Bar dataKey="count" name="Tasks" radius={[4, 4, 0, 0]} maxBarSize={56} isAnimationActive={false}>
              {data.map((row) => (
                <Cell key={row.priority} fill={PRIORITY_COLOR[row.priority]} />
              ))}
              <LabelList dataKey="count" position="top" fill={INK} fontSize={12} fontFamily={MONO} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </figure>
  );
}
