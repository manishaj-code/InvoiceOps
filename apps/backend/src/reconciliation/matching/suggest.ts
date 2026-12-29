// Turns the open debits and recorded payments of one run into suggestions
// (docs/16). Pure and deterministic: same input, same suggestions.
import { MatchClass } from '@prisma/client';
import { Money } from '../../common/money/money';
import { MATCHING } from '../matching.config';
import {
  Candidate,
  classify,
  dayDifference,
  MatchPayment,
  MatchReason,
  MatchTxn,
  scoreCandidate,
} from './score';

export interface Suggestion {
  bankTransactionId: string;
  paymentId: string;
  matchClass: MatchClass;
  score: number;
  reasons: (MatchReason | NoteReason)[];
  /** What confirming would link; null when nothing is left to link. */
  amount: Money | null;
}

/** Something a person must know that earns no score. */
export interface NoteReason {
  signal: 'duplicate' | 'ambiguous' | 'combined';
  matched: true;
  weight: 0;
  detail: string;
}

/** A debit already confirmed against payments, used to spot it being sent twice. */
export interface SettledTxn extends MatchTxn {
  paymentIds: string[];
}

export interface SuggestInput {
  /** Open debits, in date then row order. */
  transactions: MatchTxn[];
  /** Recorded payments, including the fully matched ones (remaining zero). */
  payments: MatchPayment[];
  settled: SettledTxn[];
  /** `${bankTransactionId}:${paymentId}` pairs a person rejected. */
  rejected: ReadonlySet<string>;
  toleranceDays: number;
}

export const pairKey = (bankTransactionId: string, paymentId: string) =>
  `${bankTransactionId}:${paymentId}`;

const comparable = (value: string) =>
  value.trim().toLowerCase().replace(/\s+/g, ' ');

/** Same money, same reference or wording, close in time. */
function isTwin(a: MatchTxn, b: MatchTxn, toleranceDays: number): boolean {
  if (a.currency !== b.currency || !a.amount.eq(b.amount)) return false;
  if (dayDifference(a.date, b.date) > toleranceDays) return false;
  const reference = comparable(a.reference);
  return reference
    ? reference === comparable(b.reference)
    : !comparable(b.reference) &&
        comparable(a.description) === comparable(b.description);
}

const note = (signal: NoteReason['signal'], detail: string): NoteReason => ({
  signal,
  matched: true,
  weight: 0,
  detail,
});

const nameOf = (payment: MatchPayment) => payment.paymentNumber ?? payment.id;

function subsets<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  return items.flatMap((item, index) =>
    subsets(items.slice(index + 1), size - 1).map((rest) => [item, ...rest]),
  );
}

/**
 * The payments that together make up one debit: each named by the bank text
 * (by its own reference or invoice number, or all of one vendor the text
 * names), adding up to exactly the debit. Two possible sets suggest nothing.
 */
function combination(
  txn: MatchTxn,
  input: SuggestInput,
  open: MatchPayment[],
): { payment: MatchPayment; candidate: Candidate }[] | null {
  const pool = open
    .filter(
      (payment) =>
        payment.currency === txn.currency &&
        payment.remaining.cmp(txn.amount) < 0 &&
        !input.rejected.has(pairKey(txn.id, payment.id)),
    )
    .map((payment) => ({
      payment,
      candidate: scoreCandidate(txn, payment, input.toleranceDays),
    }))
    .filter(({ candidate: c }) => c.referenceHit || c.invoiceHit || c.vendorHit)
    .slice(0, MATCHING.maxCombinationPool);

  const found: (typeof pool)[] = [];
  for (let size = 2; size <= MATCHING.maxSuggestions; size += 1) {
    for (const set of subsets(pool, size)) {
      const sum = set.reduce(
        (total, entry) => total.add(entry.payment.remaining),
        Money.zero(),
      );
      const named = set.every(
        ({ candidate: c }) => c.referenceHit || c.invoiceHit,
      );
      const oneVendor =
        new Set(set.map((entry) => entry.payment.vendorName)).size === 1;
      if (sum.eq(txn.amount) && (named || oneVendor)) found.push(set);
    }
  }
  return found.length === 1 ? found[0] : null;
}

/**
 * A suggestion that another one equals is not certain: it says so, and is
 * never "exact", so it cannot be confirmed in bulk.
 */
function flagAmbiguous(
  suggestions: Suggestion[],
  nameById: Map<string, string>,
): Suggestion[] {
  const certain = (s: Suggestion) =>
    s.matchClass === MatchClass.EXACT_MATCH ||
    s.matchClass === MatchClass.PROBABLE_MATCH;
  const combined = (s: Suggestion) =>
    s.reasons.some((reason) => reason.signal === 'combined');
  const rivals = (a: Suggestion, b: Suggestion) =>
    a !== b &&
    !combined(a) &&
    !combined(b) &&
    a.matchClass === b.matchClass &&
    (a.matchClass === MatchClass.EXACT_MATCH || a.score === b.score);

  return suggestions.map((s) => {
    if (!certain(s)) return s;
    const payments = suggestions.filter(
      (o) => o.bankTransactionId === s.bankTransactionId && rivals(s, o),
    );
    const rows = suggestions.filter(
      (o) => o.paymentId === s.paymentId && rivals(s, o),
    );
    if (!payments.length && !rows.length) return s;
    const detail = payments.length
      ? `${payments.map((o) => nameById.get(o.paymentId)).join(', ')} fits this bank row equally well; choose one`
      : `This payment fits ${rows.length + 1} bank rows equally well; choose one`;
    return {
      ...s,
      matchClass: MatchClass.PROBABLE_MATCH,
      reasons: [...s.reasons, note('ambiguous', detail)],
    };
  });
}

interface Ranked {
  payment: MatchPayment;
  candidate: Candidate;
  matchClass: MatchClass;
}

/** Strongest first. */
export const CLASS_RANK: Record<MatchClass, number> = {
  EXACT_MATCH: 0,
  PROBABLE_MATCH: 1,
  PARTIAL_MATCH: 2,
  AMOUNT_MISMATCH: 3,
  POSSIBLE_DUPLICATE_PAYMENT: 4,
  UNMATCHED: 5,
};

function rank(
  txn: MatchTxn,
  input: SuggestInput,
  payments: MatchPayment[],
): Ranked[] {
  return payments
    .filter(
      (payment) =>
        payment.currency === txn.currency &&
        !input.rejected.has(pairKey(txn.id, payment.id)),
    )
    .map((payment) => {
      const candidate = scoreCandidate(txn, payment, input.toleranceDays);
      return { payment, candidate, matchClass: classify(candidate) };
    })
    .filter((entry) => entry.matchClass !== MatchClass.UNMATCHED)
    .sort(
      (a, b) =>
        CLASS_RANK[a.matchClass] - CLASS_RANK[b.matchClass] ||
        b.candidate.score - a.candidate.score ||
        a.payment.date.localeCompare(b.payment.date) ||
        a.payment.id.localeCompare(b.payment.id),
    );
}

export function suggest(input: SuggestInput): Suggestion[] {
  const open = input.payments.filter((p) => p.remaining.cmp(Money.zero()) > 0);
  const closed = input.payments.filter(
    (p) => p.remaining.cmp(Money.zero()) <= 0,
  );
  const seen: { txn: MatchTxn; paymentIds: string[] }[] = [];
  const result: Suggestion[] = [];

  for (const txn of input.transactions) {
    const ranked = rank(txn, input, open).slice(0, MATCHING.maxSuggestions);
    const twin =
      input.settled.find(
        (other) =>
          other.id !== txn.id && isTwin(txn, other, input.toleranceDays),
      ) ?? seen.find((entry) => isTwin(txn, entry.txn, input.toleranceDays));
    const twinPayments = twin?.paymentIds ?? [];

    // A debit identical to an earlier one, or one that names a payment already
    // settled by the bank, is flagged before any ordinary suggestion.
    const repeated =
      input.payments.find(
        (p) =>
          twinPayments.includes(p.id) &&
          !input.rejected.has(pairKey(txn.id, p.id)),
      ) ??
      (ranked.length
        ? undefined
        : rank(
            txn,
            input,
            closed.map((p) => ({ ...p, remaining: txn.amount })),
          ).find(
            (entry) =>
              entry.candidate.referenceHit && entry.candidate.exactAmount,
          )?.payment);

    if (repeated) {
      const payment = input.payments.find((p) => p.id === repeated.id)!;
      const candidate = scoreCandidate(txn, payment, input.toleranceDays);
      const available = payment.remaining.cmp(txn.amount) >= 0;
      result.push({
        bankTransactionId: txn.id,
        paymentId: payment.id,
        matchClass: MatchClass.POSSIBLE_DUPLICATE_PAYMENT,
        score: candidate.score,
        reasons: [
          ...candidate.reasons,
          note(
            'duplicate',
            twin
              ? 'Another bank debit has the same amount and reference or description'
              : 'This payment is already matched to a bank debit',
          ),
        ],
        amount: available ? txn.amount : null,
      });
    }

    const parts =
      repeated || ranked.some((entry) => entry.candidate.exactAmount)
        ? null
        : combination(txn, input, open);
    if (parts) {
      const names = parts.map((part) => nameOf(part.payment)).join(' + ');
      for (const part of parts) {
        result.push({
          bankTransactionId: txn.id,
          paymentId: part.payment.id,
          matchClass: MatchClass.PROBABLE_MATCH,
          score: part.candidate.score,
          reasons: [
            ...part.candidate.reasons,
            note(
              'combined',
              `${names} together add up to ${txn.amount.toString()} ${txn.currency}; confirm each one`,
            ),
          ],
          amount: part.payment.remaining,
        });
      }
    }

    for (const entry of parts ? [] : ranked) {
      if (entry.payment.id === repeated?.id) continue;
      result.push({
        bankTransactionId: txn.id,
        paymentId: entry.payment.id,
        matchClass: repeated
          ? MatchClass.POSSIBLE_DUPLICATE_PAYMENT
          : entry.matchClass,
        score: entry.candidate.score,
        reasons: entry.candidate.reasons,
        amount:
          entry.candidate.amountRelation < 0
            ? txn.amount
            : entry.payment.remaining,
      });
    }

    seen.push({
      txn,
      paymentIds: ranked.length ? [ranked[0].payment.id] : [],
    });
  }
  return flagAmbiguous(
    result,
    new Map(input.payments.map((p) => [p.id, nameOf(p)])),
  );
}
