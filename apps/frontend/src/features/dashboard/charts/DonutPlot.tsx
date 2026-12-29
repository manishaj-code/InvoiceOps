import { Link, useNavigate } from 'react-router';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { ChartRow, ChartSpec } from '../chart-data';
import { CHART_HEIGHT, DEFAULT_FILL } from './chart-theme';
import { RowTip } from './ChartTooltip';

const INNER_RADIUS = '62%';
const OUTER_RADIUS = '92%';

/** Shares of a whole: the total in the centre, a legend of counts that links to each list. */
export function DonutPlot({ spec }: { spec: ChartSpec }) {
  const navigate = useNavigate();
  const total = spec.rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative min-w-40 flex-1" style={{ height: CHART_HEIGHT }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as ChartRow | undefined;
                return active && row ? <RowTip row={row} /> : null;
              }}
            />
            <Pie
              data={spec.rows}
              dataKey="value"
              nameKey="label"
              innerRadius={INNER_RADIUS}
              outerRadius={OUTER_RADIUS}
              stroke="var(--card)"
              isAnimationActive={false}
              onClick={(_, index) => {
                const href = spec.rows[index]?.href;
                if (href) void navigate(href);
              }}
            >
              {spec.rows.map((row) => (
                <Cell
                  key={row.label}
                  fill={row.fill ?? DEFAULT_FILL}
                  cursor={row.href ? 'pointer' : 'default'}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums">{total}</span>
          <span className="text-xs text-muted-foreground">{spec.valueLabel}</span>
        </div>
      </div>
      <ul aria-label={`${spec.title} legend`} className="min-w-40 flex-1 space-y-1">
        {spec.rows.map((row) => (
          <li key={row.label} className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-sm"
              style={{ background: row.fill ?? DEFAULT_FILL }}
            />
            {row.href ? (
              <Link to={row.href} className="flex-1 hover:underline">
                {row.label}
              </Link>
            ) : (
              <span className="flex-1">{row.label}</span>
            )}
            <span className="font-medium tabular-nums">{row.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
