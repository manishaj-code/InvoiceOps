// Counts and amounts shown for bank rows. A transaction's class is that of its
// strongest open suggestion, so the counts and the filters always agree.
import { MatchClass, MatchStatus, TxnReconState } from '@prisma/client';
import { Money } from '../common/money/money';
import {
  categorize,
  CategoryMatch,
  FINDING_CODES,
  FindingCode,
  strongest,
} from './findings/category';
import { dayDifference } from './matching/score';
import { absoluteAmount, isoDate, isOutgoing, sumMatched } from './match-store';

export interface SummaryTxn {
  id: string;
  txnDate: Date;
  currency: string;
  signedAmount: { toFixed(): string };
  reconState: TxnReconState;
  matches: {
    status: MatchStatus;
    matchClass: MatchClass;
    score: { toFixed(): string };
    reasons: unknown;
    matchedAmount: { toFixed(): string } | null;
    payment: {
      status: string;
      paymentDate: Date;
      allocations: { id: string }[];
    } | null;
  }[];
}

/** Columns `summarize` needs. */
export const SUMMARY_SELECT = {
  id: true,
  statementId: true,
  txnDate: true,
  currency: true,
  signedAmount: true,
  reconState: true,
  matches: {
    select: {
      status: true,
      matchClass: true,
      score: true,
      reasons: true,
      matchedAmount: true,
      payment: {
        select: {
          status: true,
          paymentDate: true,
          allocations: { where: { reversedAt: null }, select: { id: true } },
        },
      },
    },
  },
} as const;

function categoryMatches(
  txn: SummaryTxn,
  toleranceDays: number,
): CategoryMatch[] {
  return (
    txn.matches
      // A suggestion for a payment voided since the run is not shown either.
      .filter(
        (m) => !(m.status === 'SUGGESTED' && m.payment?.status === 'VOID'),
      )
      .map((m) => ({
        status: m.status,
        matchClass: m.matchClass,
        score: Number(m.score.toFixed()),
        signals: ((m.reasons ?? []) as { signal: string }[]).map(
          (reason) => reason.signal,
        ),
        withinTolerance:
          !m.payment ||
          dayDifference(isoDate(txn.txnDate), isoDate(m.payment.paymentDate)) <=
            toleranceDays,
        withoutInvoice: !!m.payment && m.payment.allocations.length === 0,
      }))
  );
}

export const categoryOf = (
  txn: SummaryTxn,
  toleranceDays: number,
): FindingCode =>
  categorize({ ...txn, matches: categoryMatches(txn, toleranceDays) });

/** Null for credits and for transactions that are fully matched. */
export function openClass(txn: SummaryTxn): MatchClass | null {
  if (!isOutgoing(txn) || txn.reconState === TxnReconState.MATCHED) return null;
  return strongest(categoryMatches(txn, 0))?.matchClass ?? MatchClass.UNMATCHED;
}

/** Money out per currency: the total, the confirmed part and the rest. */
function amounts(transactions: SummaryTxn[]) {
  const byCurrency = new Map<string, { outgoing: Money; matched: Money }>();
  for (const txn of transactions.filter(isOutgoing)) {
    const sum = byCurrency.get(txn.currency) ?? {
      outgoing: Money.zero(),
      matched: Money.zero(),
    };
    byCurrency.set(txn.currency, {
      outgoing: sum.outgoing.add(absoluteAmount(txn)),
      matched: sum.matched.add(
        sumMatched(txn.matches.filter((m) => m.status === 'CONFIRMED')),
      ),
    });
  }
  return [...byCurrency]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, { outgoing, matched }]) => ({
      currency,
      outgoing: outgoing.toString(),
      matched: matched.toString(),
      unmatched: outgoing.sub(matched).toString(),
    }));
}

const zeroes = <T extends string>(keys: readonly T[]) =>
  Object.fromEntries(keys.map((key) => [key, 0])) as Record<T, number>;

export function summarize(transactions: SummaryTxn[], toleranceDays: number) {
  const byState = zeroes(Object.values(TxnReconState));
  const byClass = zeroes(Object.values(MatchClass));
  const byCategory = zeroes(FINDING_CODES);
  let outgoing = 0;

  for (const txn of transactions) {
    byState[txn.reconState] += 1;
    byCategory[categoryOf(txn, toleranceDays)] += 1;
    if (isOutgoing(txn)) outgoing += 1;
    const open = openClass(txn);
    if (open) byClass[open] += 1;
  }
  return {
    transactions: transactions.length,
    outgoing,
    /** Money in is never suggested against vendor invoices. */
    creditsForReview: transactions.length - outgoing,
    byState,
    byClass,
    byCategory,
    amounts: amounts(transactions),
  };
}

export type ReconSummary = ReturnType<typeof summarize>;
