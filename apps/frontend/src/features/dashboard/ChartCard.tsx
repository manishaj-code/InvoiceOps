import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { ChartSpec } from './chart-data';
import { BarPlot } from './charts/BarPlot';
import { DonutPlot } from './charts/DonutPlot';
import { StackedPlot } from './charts/StackedPlot';

const VIEWS = [
  { value: 'chart', label: 'Chart' },
  { value: 'table', label: 'Table' },
] as const;

function Plot({ spec }: { spec: ChartSpec }) {
  if (spec.kind === 'donut') return <DonutPlot spec={spec} />;
  if (spec.kind === 'stacked') return <StackedPlot spec={spec} />;
  return <BarPlot spec={spec} />;
}

/** The same rows as the chart, as a table: exact figures, and links where the chart has clicks. */
function ChartTable({ spec }: { spec: ChartSpec }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{spec.categoryLabel}</TableHead>
          <TableHead className="text-right">{spec.valueLabel}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {spec.rows.map((row) => (
          <TableRow key={row.label}>
            <TableCell>
              {row.href ? (
                <Link to={row.href} className="hover:underline">
                  {row.label}
                </Link>
              ) : (
                row.label
              )}
            </TableCell>
            <TableCell className="text-right tabular-nums">{row.text}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function ChartCard({ spec, actions }: { spec: ChartSpec; actions?: ReactNode }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const headingId = useId();
  const empty = spec.rows.length === 0;

  return (
    <Card className="min-w-0 gap-4 p-5" role="region" aria-labelledby={headingId}>
      <CardHeader className="flex items-start justify-between gap-4 px-0">
        <div>
          <h2 id={headingId} className="text-base font-semibold">
            {spec.title}
          </h2>
          {spec.description && <p className="text-sm text-muted-foreground">{spec.description}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {actions}
          {!empty && (
            <SegmentedControl
              appearance="compact"
              label={`${spec.title} view`}
              options={VIEWS}
              value={view}
              onChange={setView}
            />
          )}
        </div>
      </CardHeader>
      <CardContent className="px-0">
        {empty ? (
          <p className="py-16 text-center text-muted-foreground">No data for these filters.</p>
        ) : view === 'table' ? (
          <ChartTable spec={spec} />
        ) : (
          <Plot spec={spec} />
        )}
      </CardContent>
    </Card>
  );
}
