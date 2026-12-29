import { cn } from 'cn';
import type { CSSProperties, ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Loading placeholders that mirror the loaded layout, so nothing jumps when data arrives.
 * Each one is a single `role="status"` region named by `label`; its shapes are hidden from
 * assistive technology so a screen reader announces the label once.
 */

function Region({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className={className}>
      <div aria-hidden="true" className="contents">
        {children}
      </div>
    </div>
  );
}

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** A card heading line followed by text lines; the last line is shorter, like prose. */
function Lines({ count, className }: { count: number; className?: string }) {
  return (
    <div className={cn('space-y-2.5', className)}>
      {range(count).map((line) => (
        <Skeleton key={line} className={cn('h-3.5', line === count - 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  );
}

/** A titled block: the default placeholder for a panel or tab. */
export function CardSkeleton({ label, lines = 4 }: { label: string; lines?: number }) {
  return (
    <Region label={label}>
      <Card className="gap-4 py-4 shadow-none">
        <div className="px-4">
          <Skeleton className="h-4 w-40" />
        </div>
        <Lines count={lines} className="px-4" />
      </Card>
    </Region>
  );
}

export type SkeletonColumn = {
  /** The column heading, shown as real text so the table keeps its shape. */
  header: string;
  /** Right-aligned columns hold money, dates and counts. */
  align?: 'right';
  /** Tailwind width of the placeholder bar. */
  bar?: string;
  /** Draws a pill instead of a text bar (status chips). */
  pill?: boolean;
};

/** A table card: real headings, then rows of bars. */
export function TableSkeleton({
  label,
  columns,
  rows = 6,
}: {
  label: string;
  columns: SkeletonColumn[];
  rows?: number;
}) {
  const grid: CSSProperties = { gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` };
  return (
    <Region label={label}>
      <Card className="gap-0 overflow-hidden py-0 shadow-none">
        <div style={grid} className="grid gap-4 border-b bg-surface/70 px-4 py-3">
          {columns.map((column) => (
            <span
              key={column.header}
              className={cn(
                'truncate text-xs font-medium text-muted-foreground',
                column.align === 'right' && 'text-right',
              )}
            >
              {column.header}
            </span>
          ))}
        </div>
        {range(rows).map((row) => (
          <div key={row} style={grid} className="grid h-14 items-center gap-4 border-b px-4 last:border-b-0">
            {columns.map((column) => (
              <Skeleton
                key={column.header}
                className={cn(
                  column.pill ? 'h-6 rounded-full' : 'h-3.5',
                  column.bar ?? (column.pill ? 'w-20' : 'w-24'),
                  column.align === 'right' && 'ml-auto',
                )}
              />
            ))}
          </div>
        ))}
      </Card>
    </Region>
  );
}

/** One headline figure: icon tile, caption, value and a hint line. */
function StatTile() {
  return (
    <Card className="flex-row items-start gap-3 px-4 py-4 shadow-none">
      <Skeleton className="size-10 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-32" />
        <Skeleton className="h-3 w-20" />
      </div>
    </Card>
  );
}

export function StatGridSkeleton({ label, count = 4 }: { label: string; count?: number }) {
  return (
    <Region label={label} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {range(count).map((tile) => (
        <StatTile key={tile} />
      ))}
    </Region>
  );
}

/** A chart card: title, then a plot area with a few bars of varying height. */
export function ChartGridSkeleton({ label, count = 4 }: { label: string; count?: number }) {
  const heights = ['h-16', 'h-28', 'h-20', 'h-36', 'h-24', 'h-32', 'h-14'];
  return (
    <Region label={label} className="grid gap-3 lg:grid-cols-2">
      {range(count).map((panel) => (
        <Card key={panel} className="gap-4 py-4 shadow-none">
          <div className="space-y-2 px-4">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-28" />
          </div>
          <div className="flex h-44 items-end gap-3 px-4">
            {heights.map((height) => (
              <Skeleton key={height} className={cn('flex-1 rounded-sm', height)} />
            ))}
          </div>
        </Card>
      ))}
    </Region>
  );
}

/** A grid of small cards (report types, statements). */
export function CardGridSkeleton({ label, count = 6 }: { label: string; count?: number }) {
  return (
    <Region label={label} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {range(count).map((card) => (
        <Card key={card} className="gap-3 px-4 py-4 shadow-none">
          <Skeleton className="size-9 rounded-lg" />
          <Skeleton className="h-4 w-36" />
          <Lines count={2} />
        </Card>
      ))}
    </Region>
  );
}

/** Settings and edit pages: stacked cards of label-over-input fields. */
export function FormSkeleton({
  label,
  sections = 2,
  fields = 3,
}: {
  label: string;
  sections?: number;
  fields?: number;
}) {
  return (
    <Region label={label} className="space-y-4">
      {range(sections).map((section) => (
        <Card key={section} className="gap-4 py-4 shadow-none">
          <div className="space-y-2 px-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <div className="grid gap-4 px-4 sm:grid-cols-2">
            {range(fields).map((field) => (
              <div key={field} className="space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-9 w-full" />
              </div>
            ))}
          </div>
        </Card>
      ))}
    </Region>
  );
}

/** A detail page: title row with chips, then a wide column and a narrow column of cards. */
export function DetailSkeleton({ label }: { label: string }) {
  return (
    <Region label={label} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <div className="flex gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="gap-4 py-4 shadow-none">
            <div className="px-4">
              <Skeleton className="h-4 w-40" />
            </div>
            <Lines count={5} className="px-4" />
          </Card>
          <Card className="gap-4 py-4 shadow-none">
            <div className="px-4">
              <Skeleton className="h-4 w-32" />
            </div>
            <Lines count={3} className="px-4" />
          </Card>
        </div>
        <Card className="h-fit gap-4 py-4 shadow-none">
          <div className="px-4">
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="space-y-4 px-4">
            {range(4).map((row) => (
              <div key={row} className="space-y-1.5">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </Region>
  );
}

/** Rows with a leading avatar or dot, for timelines and short lists. */
export function ListSkeleton({ label, rows = 5 }: { label: string; rows?: number }) {
  return (
    <Region label={label} className="space-y-3">
      {range(rows).map((row) => (
        <div key={row} className="flex items-center gap-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </Region>
  );
}
