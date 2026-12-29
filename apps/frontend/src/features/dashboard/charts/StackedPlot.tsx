import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ChartRow, ChartSpec } from '../chart-data';
import { DEFAULT_FILL } from './chart-theme';
import { RowTip } from './ChartTooltip';

const PLOT_HEIGHT = 56;
const BAR_THICKNESS = 28;

/** Two parts of one whole in a single bar: each part is a row, the bar is their total. */
export function StackedPlot({ spec }: { spec: ChartSpec }) {
  // One datum holding every part under its label, so Recharts stacks them in one bar.
  const datum: Record<string, string | number> = { name: spec.title };
  for (const row of spec.rows) datum[row.label] = row.value;
  const byLabel = new Map<string, ChartRow>(spec.rows.map((row) => [row.label, row]));

  return (
    <div className="space-y-3">
      <ResponsiveContainer width="100%" height={PLOT_HEIGHT}>
        <BarChart data={[datum]} layout="vertical" margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" hide />
          <Tooltip
            cursor={false}
            content={({ active, payload }) => {
              const row = byLabel.get(String(payload?.[0]?.dataKey ?? ''));
              return active && row ? <RowTip row={row} /> : null;
            }}
          />
          {spec.rows.map((row, index) => (
            <Bar
              key={row.label}
              dataKey={row.label}
              stackId="settlement"
              fill={row.fill ?? DEFAULT_FILL}
              barSize={BAR_THICKNESS}
              isAnimationActive={false}
              radius={
                index === 0 ? [4, 0, 0, 4] : index === spec.rows.length - 1 ? [0, 4, 4, 0] : 0
              }
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
      <ul aria-label={`${spec.title} legend`} className="space-y-1">
        {spec.rows.map((row) => (
          <li key={row.label} className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-sm"
              style={{ background: row.fill ?? DEFAULT_FILL }}
            />
            <span className="flex-1">{row.label}</span>
            <span className="font-medium tabular-nums">{row.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
