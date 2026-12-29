import { useState } from 'react';
import { ErrorState } from '@/components/QueryState';
import { StatusChip } from '@/components/app/StatusChip';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/features/auth/auth-context';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import type { Investigation, Proposal } from '@/types/investigator';
import { formatDate, formatMoney } from '@/utils/format';
import { reported, useConfirmExplanation, useInvestigation } from './api';

const STATUS = {
  EXPLAINED: { tone: 'success', label: 'Explained' },
  AMBIGUOUS: { tone: 'warning', label: 'More than one answer' },
  NOT_EXPLAINED: { tone: 'neutral', label: 'Not explained' },
} as const;

const OUTCOME = {
  FOUND: 'Found',
  NOT_FOUND: 'Not found',
  LIMIT: 'Limit',
} as const;

/**
 * What the investigator found for a statement's unmatched rows, or for one of
 * them. It suggests; a person confirms.
 */
export function InvestigatePanel({
  statementId,
  transactionId,
  locale,
  onDecided,
}: {
  statementId: string;
  transactionId?: string;
  locale: string;
  onDecided?: () => void;
}) {
  const { data, error, refetch } = useInvestigation(statementId, transactionId);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Investigating…
      </p>
    );
  }
  return (
    <section aria-label="Investigation" className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Suggestions only; nothing is saved until you confirm.{' '}
        {data.deductionRules.length
          ? `Deduction rules: ${data.deductionRules.join(', ')}.`
          : 'No deduction rules are configured, so no short payment is assumed to be a deduction.'}
        {data.truncated &&
          ` Showing the first ${data.rows.length} of ${data.totalRows} unmatched rows.`}
      </p>
      {data.rows.length === 0 && <p className="text-sm">No unmatched money-out rows are left.</p>}
      {data.rows.map((row) => (
        <Answer key={row.transactionId} row={row} locale={locale} onDecided={onDecided} />
      ))}
    </section>
  );
}

function Answer({
  row,
  locale,
  onDecided,
}: {
  row: Investigation;
  locale: string;
  onDecided?: () => void;
}) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const shown = row.proposals.filter((p) => !dismissed.includes(p.id));
  const status = STATUS[row.status];
  const money = (value: string) => formatMoney(value, row.currency, locale);

  return (
    <article
      aria-label={`${row.description || row.reference || 'Bank row'} ${row.amount}`}
      className="space-y-2 rounded-xl border bg-card p-4"
    >
      <header className="flex flex-wrap items-center gap-2">
        <h4 className="font-semibold tabular-nums">
          {formatDate(row.txnDate, locale)} · {money(row.amount)}
        </h4>
        <StatusChip tone={status.tone} label={status.label} />
        <span className="w-full text-sm break-words">
          {row.description}
          {row.reference && ` · ${row.reference}`}
        </span>
      </header>
      {row.warnings.map((warning) => (
        <p key={warning} role="alert" className="text-sm text-destructive">
          {warning}
        </p>
      ))}
      {shown.length > 1 && (
        <p className="text-sm">These fit equally well. Check which one was paid.</p>
      )}
      {shown.map((proposal) => (
        <ProposalCard
          key={proposal.id}
          transactionId={row.transactionId}
          proposal={proposal}
          money={money}
          onDecided={onDecided}
          onDismiss={() => setDismissed([...dismissed, proposal.id])}
        />
      ))}
      <details open={shown.length === 0}>
        <summary className="cursor-pointer text-sm">What it tried ({row.trace.length})</summary>
        <ol className="mt-2 space-y-1 text-sm">
          {row.trace.map((step, index) => (
            <li key={`${step.code}-${index}`}>
              <span className="font-medium">
                {OUTCOME[step.outcome]}: {step.label}.
              </span>{' '}
              {step.detail}
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}

function ProposalCard({
  transactionId,
  proposal,
  money,
  onDismiss,
  onDecided,
}: {
  transactionId: string;
  proposal: Proposal;
  money: (value: string) => string;
  onDismiss: () => void;
  onDecided?: () => void;
}) {
  const mayPay = usePermission('payment.write');
  const mayAdjust = usePermission('adjustment.write');
  const confirm = useConfirmExplanation();
  const idempotency = useIdempotencyKey();
  const deducts = proposal.lines.some((line) => Number(line.deduction) !== 0);
  const needsAdmin = deducts && !mayAdjust;

  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
      <p className="font-medium">{proposal.summary}</p>
      {proposal.vendorName && <p>Vendor: {proposal.vendorName}</p>}
      {proposal.lines.length > 0 && (
        <ul className="space-y-0.5 tabular-nums">
          {proposal.lines.map((line) => (
            <li key={line.invoiceId}>
              {line.invoiceNumber ?? 'Invoice with no number'}: owed {money(line.outstanding)}, pays{' '}
              {money(line.pay)}
              {Number(line.deduction) !== 0 && `, deduction ${money(line.deduction)}`}
              {Number(line.remaining) !== 0 && `, ${money(line.remaining)} stays open`}
            </li>
          ))}
        </ul>
      )}
      {needsAdmin && <p>Booking the deduction needs an Admin.</p>}
      <div className="flex flex-wrap gap-2">
        {mayPay && (
          <Button
            size="sm"
            disabled={needsAdmin || confirm.isPending}
            onClick={() => {
              const request = { transactionId, proposalId: proposal.id };
              const key = idempotency.keyFor(request);
              void confirm.mutateAsync({ ...request, key }).then(() => onDecided?.(), reported);
            }}
          >
            {confirm.isPending ? 'Confirming…' : 'Confirm'}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onDismiss}>
          Not this one
        </Button>
      </div>
    </div>
  );
}
