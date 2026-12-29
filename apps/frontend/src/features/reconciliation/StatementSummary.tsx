import { Progress } from '@/components/ui/progress';
import type { ReconSummary } from '@/types/reconciliation';
import { formatMoney } from '@/utils/format';
import { exceptionCount } from './presentation';

/** One line of headline figures; money is shown per currency, never added across. */
export function StatementSummary({ summary, locale }: { summary: ReconSummary; locale: string }) {
  const exceptions = exceptionCount(summary);
  return (
    <section
      aria-label="Reconciliation overview"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm tabular-nums"
    >
      <Progress
        label="Matched rows"
        value={summary.byState.MATCHED}
        max={summary.transactions}
        className="w-28"
      />
      <p className="font-medium">
        {summary.byState.MATCHED} of {summary.transactions} rows matched
      </p>
      {summary.amounts.map((row) => (
        <p key={row.currency} className="text-muted-foreground">
          <span className="text-foreground">{formatMoney(row.matched, row.currency, locale)}</span> of{' '}
          {formatMoney(row.outgoing, row.currency, locale)} paid out matched ·{' '}
          <span className="text-foreground">{formatMoney(row.unmatched, row.currency, locale)}</span>{' '}
          open
        </p>
      ))}
      <p className="text-muted-foreground">{summary.byState.SUGGESTED} to review</p>
      <p className={exceptions > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}>
        {exceptions} {exceptions === 1 ? 'exception' : 'exceptions'}
      </p>
      {summary.creditsForReview > 0 && (
        <p className="text-muted-foreground">{summary.creditsForReview} money in, to review</p>
      )}
    </section>
  );
}
