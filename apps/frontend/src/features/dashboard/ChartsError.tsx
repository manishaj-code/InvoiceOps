import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * The charts come from one request, so a failure covers all of them; the figures and
 * recent invoices above and below stay on screen.
 */
export function ChartsError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex min-h-44 flex-col items-center justify-center gap-3 rounded-md border border-danger-ink/20 bg-danger-soft p-6 text-center"
    >
      <span className="flex size-9 items-center justify-center rounded-full border border-danger-ink/20 bg-card text-danger-ink">
        <TriangleAlert aria-hidden className="size-4" />
      </span>
      <div className="space-y-1">
        <p className="text-sm font-medium text-danger-ink">Unable to load the charts</p>
        <p className="text-xs text-muted-foreground">
          {error.message} The rest of the dashboard is unaffected.
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw aria-hidden />
        Retry
      </Button>
    </div>
  );
}
