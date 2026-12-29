import { useState } from 'react';
import { Link } from 'react-router';
import { StatusChip } from '@/components/app/StatusChip';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import type { BankTransaction, Match } from '@/types/reconciliation';
import { enumLabel, formatDate, formatDateTime, formatMoney } from '@/utils/format';
import { apiCents } from '@/utils/money';
import { classTone } from './presentation';
import { reported, useConfirmMatch, useRejectMatch, useReverseMatch } from './api';
import { ComparisonTable } from './ComparisonTable';
import { ReasonList } from './ReasonList';

/** One suggestion or decision, with what can still be done to it. */
export function MatchCard({
  statementId,
  txn,
  match,
  locale,
  onDecided,
}: {
  statementId: string;
  txn: BankTransaction;
  match: Match;
  locale: string;
  onDecided?: () => void;
}) {
  const confirm = useConfirmMatch(statementId);
  const reject = useRejectMatch(statementId);
  const reverse = useReverseMatch();
  const idempotency = useIdempotencyKey();
  const [amount, setAmount] = useState(match.matchedAmount ?? '');
  const [notes, setNotes] = useState('');
  const [dialog, setDialog] = useState<'reject' | 'reverse' | 'duplicate' | null>(null);
  const money = (value: string) => formatMoney(value, txn.currency, locale);
  const { payment } = match;
  const title = payment?.paymentNumber ?? 'Payment';
  const duplicate = match.matchClass === 'POSSIBLE_DUPLICATE_PAYMENT';
  // A pair a person chose carries the engine's class, which may say "unmatched".
  const byHand = match.reasons.some((reason) => reason.signal === 'manual');

  const submit = () => {
    if (!payment) return;
    const body = {
      bankTransactionId: txn.id,
      paymentId: payment.id,
      ...(amount.trim() && { amount: amount.trim() }),
      ...(notes.trim() && { notes: notes.trim() }),
    };
    // A part of the row left unmatched still needs a decision, so the row stays open.
    const matched =
      body.amount ??
      (apiCents(payment.unmatchedAmount) < apiCents(txn.unmatchedAmount)
        ? payment.unmatchedAmount
        : txn.unmatchedAmount);
    const settles = apiCents(matched) >= apiCents(txn.unmatchedAmount);
    // Awaited, not a mutate callback: the refetch replaces this card first.
    void confirm.mutateAsync({ body, key: idempotency.keyFor(body) }).then(() => {
      // A later confirmation of the same pair is a new request, not a replay.
      idempotency.reset();
      if (settles) onDecided?.();
    }, reported);
  };

  const rejectSuggestion = (reason: string) => {
    const others = txn.matches.some((m) => m.status === 'SUGGESTED' && m.id !== match.id);
    void reject.mutateAsync({ matchId: match.id, reason }).then(() => {
      setDialog(null);
      if (!others) onDecided?.();
    }, reported);
  };

  return (
    <article
      aria-label={`${enumLabel(match.status)} ${title}`}
      className="space-y-3 rounded-xl border bg-card p-3"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">
          {payment ? (
            <Link className="text-primary hover:underline" to={`/payments/${payment.id}`}>
              {title}
            </Link>
          ) : (
            title
          )}
          {payment?.vendorName && ` · ${payment.vendorName}`}
        </h4>
        <span className="flex flex-wrap items-center gap-1.5 text-sm">
          <StatusChip
            tone={byHand ? 'info' : classTone(match.matchClass)}
            label={byHand ? 'Chosen by hand' : enumLabel(match.matchClass)}
          />
          <span className="text-muted-foreground tabular-nums">
            {enumLabel(match.status)} · score {Math.round(Number(match.score))} of 100
          </span>
        </span>
      </header>
      {payment && (
        <p className="text-sm">
          {money(payment.amount)} paid {formatDate(payment.paymentDate, locale)}
          {payment.reference && ` · ${payment.reference}`} · {money(payment.unmatchedAmount)} not yet
          matched
        </p>
      )}
      <ComparisonTable txn={txn} match={match} locale={locale} />
      <ReasonList reasons={match.reasons} />
      {match.matchedAmount && match.status === 'CONFIRMED' && (
        <p className="text-sm font-medium">Matched {money(match.matchedAmount)}</p>
      )}
      {match.decidedAt && (
        <p className="text-xs text-muted-foreground">
          {match.status === 'REJECTED' ? 'Rejected' : 'Confirmed'} on{' '}
          {formatDateTime(match.decidedAt, locale)}
          {match.decidedBy && ` by ${match.decidedBy.name}`}
        </p>
      )}
      {match.notes && <p className="text-sm">Note: {match.notes}</p>}
      {match.reversalReason && (
        <p className="text-sm">
          Reversed: {match.reversalReason}
          {match.reversedAt && ` · ${formatDateTime(match.reversedAt, locale)}`}
          {match.reversedBy && ` by ${match.reversedBy.name}`}
        </p>
      )}
      {match.stale && (
        <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">
          This payment has been matched elsewhere since the last run. Run matching again.
        </p>
      )}
      {match.status === 'SUGGESTED' && (
        <div
          role="group"
          aria-label={`Decide on ${title}`}
          // Stays at the bottom of the panel while the comparison scrolls.
          className="sticky bottom-0 -mx-3 -mb-3 flex flex-wrap items-end gap-2 rounded-b-xl border-t bg-card p-3"
        >
          <div className="space-y-1">
            <Label htmlFor={`amount-${match.id}`}>Amount to match</Label>
            <Input
              id={`amount-${match.id}`}
              inputMode="decimal"
              className="w-32 text-right tabular-nums"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="min-w-24 flex-1 space-y-1">
            <Label htmlFor={`notes-${match.id}`}>Note (optional)</Label>
            <Input
              id={`notes-${match.id}`}
              maxLength={1000}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <Button
            size="sm"
            disabled={confirm.isPending || match.stale}
            onClick={duplicate ? () => setDialog('duplicate') : submit}
          >
            Confirm
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDialog('reject')}>
            Reject
          </Button>
        </div>
      )}
      {match.status === 'CONFIRMED' && (
        <Button size="sm" variant="outline" onClick={() => setDialog('reverse')}>
          Reverse match
        </Button>
      )}
      <ConfirmDialog
        open={dialog === 'duplicate'}
        title="Confirm a possible duplicate?"
        description="This looks like the same money paid twice. Confirm only after checking with the bank or vendor that this row belongs to this payment."
        confirmLabel="Confirm anyway"
        pending={confirm.isPending}
        onConfirm={() => {
          submit();
          setDialog(null);
        }}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'reject'}
        title="Reject this suggestion?"
        description="This payment will not be suggested for this bank row again."
        confirmLabel="Reject suggestion"
        reasonHint="A reason is required before confirming."
        reasonRequired
        pending={reject.isPending}
        onConfirm={rejectSuggestion}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'reverse'}
        title="Reverse confirmed match?"
        description={`${txn.description ?? 'This bank row'} (${money(txn.signedAmount)}) is matched to ${title}${payment?.vendorName ? ` · ${payment.vendorName}` : ''}. Reversing returns the statement row to unmatched and records an audit entry. The same reason requirement applies when rejecting a suggested match.`}
        confirmLabel="Reverse match"
        reasonHint="A reason is required before confirming."
        reasonRequired
        pending={reverse.isPending}
        onConfirm={(reason) =>
          reverse.mutate({ matchId: match.id, reason }, { onSuccess: () => setDialog(null) })
        }
        onClose={() => setDialog(null)}
      />
    </article>
  );
}
