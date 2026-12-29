/** One line that says how much needs attention and where to deal with it. Never lists issues. */
import { CircleAlert, CircleCheck, Copy, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AttentionSummary as Summary } from './attention';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function AttentionSummary({
  summary,
  onOpen,
}: {
  summary: Summary;
  onOpen: (tab: 'validation' | 'duplicates') => void;
}) {
  if (summary.total === 0) {
    return (
      <section
        aria-label="Needs attention"
        className="flex items-center gap-2 px-3 py-2 text-sm text-success-ink"
      >
        <CircleCheck aria-hidden className="size-4 shrink-0" />
        Nothing needs attention
      </section>
    );
  }
  const checks = summary.errors + summary.warnings;
  return (
    <section
      aria-label="Needs attention"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2 text-sm"
    >
      <h2 className="font-semibold">Needs attention</h2>
      {checks > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {summary.errors > 0 && (
            <span className="flex items-center gap-1 text-danger-ink">
              <CircleAlert aria-hidden className="size-4 shrink-0" />
              {plural(summary.errors, 'error', 'errors')}
            </span>
          )}
          {summary.warnings > 0 && (
            <span className="flex items-center gap-1 text-warning-ink">
              <TriangleAlert aria-hidden className="size-4 shrink-0" />
              {plural(summary.warnings, 'warning', 'warnings')}
            </span>
          )}
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => onOpen('validation')}
          >
            Open Validation
          </Button>
        </p>
      )}
      {summary.duplicates > 0 && (
        <p className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-warning-ink">
            <Copy aria-hidden className="size-4 shrink-0" />
            {summary.duplicates === 1
              ? '1 possible duplicate awaits a decision'
              : `${summary.duplicates} possible duplicates await a decision`}
          </span>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => onOpen('duplicates')}
          >
            Open Duplicates
          </Button>
        </p>
      )}
    </section>
  );
}
