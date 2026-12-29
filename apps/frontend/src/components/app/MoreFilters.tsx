import { SlidersHorizontal } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

/**
 * A "More filters" button that opens a panel of secondary filters under the bar.
 * The count shows how many are in use, so a closed panel never hides an active filter.
 */
export function MoreFilters({
  activeCount,
  children,
}: {
  activeCount: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(activeCount > 0);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        aria-controls="more-filters-panel"
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal aria-hidden className="text-muted-foreground" />
        More filters
        {activeCount > 0 && (
          <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground tabular-nums">
            {activeCount}
          </span>
        )}
      </Button>
      {open && (
        <div
          id="more-filters-panel"
          className="grid basis-full gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {children}
        </div>
      )}
    </>
  );
}
