import type { Tone } from '@/components/app/status-tones';
import type { MatchClass, TxnReconState } from '@/types/enums';
import type { BankTransaction, FindingCode, Match, ReconSummary } from '@/types/reconciliation';
import { apiCents, fromCents } from '@/utils/money';

export const stateTone = (state: TxnReconState): Tone =>
  state === 'MATCHED'
    ? 'success'
    : state === 'SUGGESTED' || state === 'PARTIALLY_MATCHED'
      ? 'info'
      : 'neutral';

export const classTone = (matchClass: MatchClass): Tone =>
  matchClass === 'EXACT_MATCH'
    ? 'success'
    : matchClass === 'PROBABLE_MATCH' || matchClass === 'PARTIAL_MATCH'
      ? 'info'
      : matchClass === 'UNMATCHED'
        ? 'neutral'
        : 'warning';

export const FINDINGS: Record<FindingCode, { label: string; tone: Tone }> = {
  EXACT: { label: 'Exact match', tone: 'success' },
  LIKELY: { label: 'Likely match', tone: 'info' },
  PARTIAL: { label: 'Partial payment', tone: 'info' },
  AMOUNT_MISMATCH: { label: 'Amount mismatch', tone: 'warning' },
  DATE_MISMATCH: { label: 'Date mismatch', tone: 'warning' },
  MULTIPLE_CANDIDATES: { label: 'Several possible matches', tone: 'warning' },
  DUPLICATE: { label: 'Possible duplicate', tone: 'warning' },
  UNMATCHED: { label: 'Unmatched', tone: 'neutral' },
  MISSING_INVOICE: { label: 'Missing invoice', tone: 'warning' },
  MATCHED: { label: 'Matched', tone: 'success' },
  MONEY_IN: { label: 'Money in', tone: 'neutral' },
};

/** Categories a person still has to act on, beyond confirming a clean suggestion. */
const EXCEPTION_CODES: FindingCode[] = [
  'PARTIAL',
  'AMOUNT_MISMATCH',
  'DATE_MISMATCH',
  'MULTIPLE_CANDIDATES',
  'DUPLICATE',
  'UNMATCHED',
  'MISSING_INVOICE',
];

export const exceptionCount = ({ byCategory }: ReconSummary) =>
  EXCEPTION_CODES.reduce((sum, code) => sum + byCategory[code], 0);

/** The suggestion that still awaits a decision, if any. */
export const bestSuggestion = (txn: BankTransaction): Match | undefined =>
  txn.matches.find((match) => match.status === 'SUGGESTED');

/**
 * How far the payment's open amount is from what the bank row still needs
 * (positive: the payment is larger). Null when they agree or there is no payment.
 */
export function amountDifference(txn: BankTransaction, match: Match): string | null {
  if (!match.payment) return null;
  const difference = apiCents(match.payment.unmatchedAmount) - apiCents(txn.unmatchedAmount);
  return difference === 0n ? null : fromCents(difference);
}
