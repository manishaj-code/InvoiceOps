import { AlertTriangle, CheckCircle2, CircleDollarSign, ListChecks } from 'lucide-react';
import { StatCard } from '@/components/app/StatCard';
import type { ReconSummary } from '@/types/reconciliation';
import { formatMoney } from '@/utils/format';
import { exceptionCount } from './presentation';

/** Headline figures of a set of bank rows; money is shown per currency, never added across. */
export function KpiCards({ summary, locale }: { summary: ReconSummary; locale: string }) {
  const lines = (field: 'matched' | 'unmatched') =>
    summary.amounts.length
      ? summary.amounts.map((row) => formatMoney(row[field], row.currency, locale))
      : '—';
  const total = summary.amounts
    .map((row) => formatMoney(row.outgoing, row.currency, locale))
    .join(', ');

  return (
    <section
      aria-label="Reconciliation overview"
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      <StatCard
        label="Matched money out"
        value={lines('matched')}
        caption={total ? `of ${total} paid out` : 'No money out yet'}
        icon={CheckCircle2}
        tone="success"
      />
      <StatCard
        label="Not yet matched"
        value={lines('unmatched')}
        caption={`${summary.outgoing - summary.byState.MATCHED} rows paid out still open`}
        icon={CircleDollarSign}
        tone="info"
      />
      <StatCard
        label="Ready to review"
        value={String(summary.byState.SUGGESTED)}
        caption={`${summary.byCategory.EXACT} exact, ${summary.byCategory.LIKELY} likely`}
        icon={ListChecks}
        tone="info"
      />
      <StatCard
        label="Exceptions"
        value={String(exceptionCount(summary))}
        caption={`${summary.byCategory.UNMATCHED} unmatched, ${summary.byCategory.DUPLICATE} possible duplicates`}
        icon={AlertTriangle}
        tone={exceptionCount(summary) > 0 ? 'warning' : 'neutral'}
      />
    </section>
  );
}
