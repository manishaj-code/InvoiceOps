import type { ChartRow } from '../chart-data';

/** The exact formatted figure, taken from the row rather than re-formatted from the plot value. */
export function RowTip({ row }: { row: Pick<ChartRow, 'label' | 'text'> }) {
  return (
    <div className="rounded-md border bg-popover px-3 py-2 shadow-sm">
      <p className="text-muted-foreground">{row.label}</p>
      <p className="font-medium">{row.text}</p>
    </div>
  );
}
