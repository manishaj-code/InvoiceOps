import { useNavigate } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ChartRow, ChartSpec } from '../chart-data';
import { BAR_SIZE, CHART_HEIGHT, compactNumber, DEFAULT_FILL, TICK } from './chart-theme';
import { RowTip } from './ChartTooltip';

/** Columns for a time series, horizontal bars for named categories. */
export function BarPlot({ spec }: { spec: ChartSpec }) {
  const navigate = useNavigate();
  const horizontal = spec.kind === 'bars';
  const category = { dataKey: 'label', type: 'category' as const, tick: TICK, tickLine: false };
  const value = {
    type: 'number' as const,
    tick: TICK,
    tickLine: false,
    axisLine: false,
    allowDecimals: false,
    tickFormatter: compactNumber,
  };
  const open = (index: number) => {
    const href = spec.rows[index]?.href;
    if (href) void navigate(href);
  };

  return (
    <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
      <BarChart data={spec.rows} layout={horizontal ? 'vertical' : 'horizontal'}>
        <CartesianGrid stroke="var(--border)" vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis {...value} />
            <YAxis {...category} width={130} />
          </>
        ) : (
          <>
            <XAxis {...category} />
            <YAxis {...value} width={48} />
          </>
        )}
        <Tooltip
          cursor={{ fill: 'var(--muted)' }}
          content={({ active, payload }) => {
            const row = payload?.[0]?.payload as ChartRow | undefined;
            return active && row ? <RowTip row={row} /> : null;
          }}
        />
        <Bar
          dataKey="value"
          maxBarSize={BAR_SIZE}
          radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
          isAnimationActive={false}
          onClick={(_, index) => open(index)}
        >
          {spec.rows.map((row) => (
            <Cell
              key={row.label}
              fill={row.fill ?? DEFAULT_FILL}
              cursor={row.href ? 'pointer' : 'default'}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
