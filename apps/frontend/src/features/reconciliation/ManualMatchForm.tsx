import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import type { BankTransaction, Candidate } from '@/types/reconciliation';
import { formatDate, formatMoney } from '@/utils/format';
import { apiCents } from '@/utils/money';
import { reported, useCandidates, useConfirmMatch } from './api';
import { ReasonList } from './ReasonList';

function gapText(candidate: Candidate, money: (value: string) => string): string {
  if (/^-?0\.00$/.test(candidate.difference)) return 'Same amount';
  return candidate.difference.startsWith('-')
    ? `Bank row is ${money(candidate.difference.slice(1))} less`
    : `Bank row is ${money(candidate.difference)} more`;
}

/** Choose any open payment; a smaller amount makes it a partial or split match. */
export function ManualMatchForm({
  statementId,
  txn,
  locale,
  onDecided,
}: {
  statementId: string;
  txn: BankTransaction;
  locale: string;
  onDecided?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [paymentId, setPaymentId] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const choices = useCandidates(txn.id, useDebouncedValue(search.trim(), 300));
  const confirm = useConfirmMatch(statementId);
  const idempotency = useIdempotencyKey();
  const money = (value: string) => formatMoney(value, txn.currency, locale);
  const chosen = choices.data?.find((candidate) => candidate.paymentId === paymentId);

  return (
    <form
      aria-label="Match by hand"
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!paymentId) return;
        const body = {
          bankTransactionId: txn.id,
          paymentId,
          ...(amount.trim() && { amount: amount.trim() }),
          ...(notes.trim() && { notes: notes.trim() }),
        };
        const matched = body.amount ?? chosen?.matchable;
        const settles = !!matched && apiCents(matched) >= apiCents(txn.unmatchedAmount);
        void confirm.mutateAsync({ body, key: idempotency.keyFor(body) }).then(() => {
          idempotency.reset();
          setPaymentId('');
          setAmount('');
          if (settles) onDecided?.();
        }, reported);
      }}
    >
      <div className="space-y-1">
        <Label htmlFor={`find-${txn.id}`}>Find a payment</Label>
        <Input
          id={`find-${txn.id}`}
          type="search"
          placeholder="Payment, reference, vendor or invoice number"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {choices.error ? (
        <p role="alert" className="text-sm text-destructive">
          {choices.error.message}
        </p>
      ) : !choices.data ? (
        <p className="text-sm text-muted-foreground">Looking for payments…</p>
      ) : choices.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No open recorded payment in {txn.currency} {search ? 'matches this search.' : 'is left.'}
        </p>
      ) : (
        <fieldset className="max-h-72 space-y-1 overflow-y-auto">
          <legend className="text-xs text-muted-foreground">
            Closest first. These are candidates, not suggestions: check before matching.
          </legend>
          {choices.data.map((candidate) => (
            <label
              key={candidate.paymentId}
              className="flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-sm has-checked:border-primary"
            >
              <input
                type="radio"
                name={`candidate-${txn.id}`}
                className="mt-1"
                checked={paymentId === candidate.paymentId}
                onChange={() => setPaymentId(candidate.paymentId)}
              />
              <span className="flex-1">
                <span className="font-medium">
                  {candidate.paymentNumber} · {candidate.vendorName ?? 'No vendor'} ·{' '}
                  {money(candidate.unmatchedAmount)} open
                </span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {formatDate(candidate.paymentDate, locale)}
                  {candidate.invoiceNumbers.length > 0 &&
                    ` · invoice ${candidate.invoiceNumbers.join(', ')}`}
                  {` · ${gapText(candidate, money)} · ${candidate.dayGap} day(s) apart`}
                  {` · score ${Math.round(Number(candidate.score))} of 100`}
                  {candidate.rejected && ' · rejected for this row earlier'}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {chosen && (
        <div className="space-y-1">
          <p className="text-sm">
            Matches up to {money(chosen.matchable)} of this row to {chosen.paymentNumber}.
          </p>
          <ReasonList reasons={chosen.reasons} />
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`part-${txn.id}`}>Amount (blank for the most possible)</Label>
          <Input
            id={`part-${txn.id}`}
            inputMode="decimal"
            className="text-right tabular-nums"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`manual-notes-${txn.id}`}>Note (optional)</Label>
          <Input
            id={`manual-notes-${txn.id}`}
            maxLength={1000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      </div>
      <Button type="submit" size="sm" disabled={!paymentId || confirm.isPending}>
        Match payment
      </Button>
    </form>
  );
}
