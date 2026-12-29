import { useState } from 'react';
import { StatusChip } from '@/components/app/StatusChip';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/features/auth/auth-context';
import type { BankTransaction } from '@/types/reconciliation';
import { formatDate, formatMoney } from '@/utils/format';
import { InvestigatePanel } from './InvestigatePanel';
import { ManualMatchForm } from './ManualMatchForm';
import { ManualRowActions } from './ManualRowActions';
import { MatchCard } from './MatchCard';
import { FINDINGS } from './presentation';
import { RecordPaymentForm } from './RecordPaymentForm';

/** Everything that can be decided about one bank row. */
export function TransactionPanel({
  statementId,
  txn,
  locale,
  manual = false,
  onDecided,
}: {
  statementId: string;
  txn: BankTransaction;
  locale: string;
  /** The row was typed in by hand, so it may be corrected or removed. */
  manual?: boolean;
  /** Called once a decision has settled what was open on the row. */
  onDecided?: () => void;
}) {
  const mayChange = usePermission('bank.import');
  const mayRecord = usePermission('payment.write');
  const [form, setForm] = useState<'manual' | 'record' | 'investigate' | null>(null);
  const current = txn.matches.filter((m) => m.status === 'CONFIRMED' || m.status === 'SUGGESTED');
  const history = txn.matches.filter((m) => m.status === 'REJECTED' || m.status === 'REVERSED');
  const open = !txn.creditForReview && txn.reconState !== 'MATCHED';
  const money = (value: string) => formatMoney(value, txn.currency, locale);

  return (
    <section aria-label="Selected transaction" className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <h3 className="font-semibold">
          {formatDate(txn.txnDate, locale)} · {money(txn.signedAmount)}
        </h3>
        <p className="text-sm">
          {txn.description ?? 'No description'}
          {txn.reference && ` · ${txn.reference}`}
        </p>
      </div>
      {txn.finding && (
        <div
          role="note"
          aria-label="Finding"
          className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm"
        >
          <p className="flex flex-wrap items-center gap-2">
            <StatusChip
              tone={FINDINGS[txn.finding.code].tone}
              label={FINDINGS[txn.finding.code].label}
            />
            {txn.finding.difference && (
              <span className="tabular-nums">Difference {money(txn.finding.difference)}</span>
            )}
            {txn.finding.dayGap !== null && (
              <span className="tabular-nums">{txn.finding.dayGap} day(s) apart</span>
            )}
          </p>
          <p>{txn.finding.reason}</p>
          <p>
            <span className="font-medium">Next step: </span>
            {txn.finding.action}
          </p>
        </div>
      )}
      {txn.creditForReview ? (
        <p className="text-sm">
          Money in – manual review. Incoming credits are excluded from automatic vendor payment
          matching; review it with your records.
        </p>
      ) : (
        <p role="status" className="text-sm tabular-nums">
          Matched {money(txn.matchedAmount)} · {money(txn.unmatchedAmount)} left
        </p>
      )}
      {current.map((match) => (
        <MatchCard
          // A decision changes what the card offers, so it starts afresh.
          key={`${match.id}-${match.status}`}
          statementId={statementId}
          txn={txn}
          match={match}
          locale={locale}
          onDecided={onDecided}
        />
      ))}
      {open && !txn.finding && current.every((m) => m.status !== 'SUGGESTED') && (
        <p className="text-sm text-muted-foreground">
          No recorded payment matched this debit. Match it to an existing payment or record a new
          payment directly.
        </p>
      )}
      {open && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-pressed={form === 'investigate'}
            onClick={() => setForm(form === 'investigate' ? null : 'investigate')}
          >
            Investigate
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-pressed={form === 'manual'}
            onClick={() => setForm(form === 'manual' ? null : 'manual')}
          >
            Match by hand
          </Button>
          {mayRecord && (
            <Button
              variant="outline"
              size="sm"
              aria-pressed={form === 'record'}
              onClick={() => setForm(form === 'record' ? null : 'record')}
            >
              Create payment from this row
            </Button>
          )}
        </div>
      )}
      {manual && mayChange && !txn.matches.some((m) => m.status === 'CONFIRMED') && (
        <ManualRowActions txn={txn} locale={locale} />
      )}
      {open && form === 'investigate' && (
        <InvestigatePanel
          statementId={statementId}
          transactionId={txn.id}
          locale={locale}
          onDecided={onDecided}
        />
      )}
      {open && form === 'manual' && (
        <ManualMatchForm
          statementId={statementId}
          txn={txn}
          locale={locale}
          onDecided={onDecided}
        />
      )}
      {open && form === 'record' && <RecordPaymentForm txn={txn} locale={locale} onDecided={onDecided} />}
      {history.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm">
            Rejected and reversed ({history.length})
          </summary>
          <div className="mt-2 space-y-2">
            {history.map((match) => (
              <MatchCard
                key={match.id}
                statementId={statementId}
                txn={txn}
                match={match}
                locale={locale}
              />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
