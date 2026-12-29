// Which exception, if any, a bank row is. One function, so the counts, the filter
// and the text shown beside a row always agree.
import { MatchClass, MatchStatus, TxnReconState } from '@prisma/client';
import { isOutgoing } from '../match-store';
import { CLASS_RANK } from '../matching/suggest';

export const FINDING_CODES = [
  'EXACT',
  'LIKELY',
  'PARTIAL',
  'AMOUNT_MISMATCH',
  'DATE_MISMATCH',
  'MULTIPLE_CANDIDATES',
  'DUPLICATE',
  'UNMATCHED',
  'MISSING_INVOICE',
  'MATCHED',
  'MONEY_IN',
] as const;
export type FindingCode = (typeof FINDING_CODES)[number];

export interface CategoryMatch {
  status: MatchStatus;
  matchClass: MatchClass;
  score: number;
  /** Signals of the notes on the suggestion (`ambiguous`, `combined`, …). */
  signals: string[];
  withinTolerance: boolean;
  /** Confirmed only: the payment is applied to no invoice. */
  withoutInvoice: boolean;
}

/** The open suggestion a person should look at first. */
export function strongest<T extends CategoryMatch>(
  matches: T[],
): T | undefined {
  return matches
    .filter((match) => match.status === MatchStatus.SUGGESTED)
    .sort(
      (a, b) =>
        CLASS_RANK[a.matchClass] - CLASS_RANK[b.matchClass] ||
        b.score - a.score,
    )[0];
}

export function categorize(txn: {
  signedAmount: { toFixed(): string };
  reconState: TxnReconState;
  matches: CategoryMatch[];
}): FindingCode {
  if (!isOutgoing(txn)) return 'MONEY_IN';
  const confirmed = txn.matches.filter(
    (match) => match.status === MatchStatus.CONFIRMED,
  );
  if (confirmed.some((match) => match.withoutInvoice)) {
    return 'MISSING_INVOICE';
  }
  if (txn.reconState === TxnReconState.MATCHED) return 'MATCHED';
  if (txn.reconState === TxnReconState.PARTIALLY_MATCHED) return 'PARTIAL';

  const best = strongest(txn.matches);
  if (!best) return 'UNMATCHED';
  if (best.matchClass === MatchClass.POSSIBLE_DUPLICATE_PAYMENT) {
    return 'DUPLICATE';
  }
  if (best.signals.includes('ambiguous')) return 'MULTIPLE_CANDIDATES';
  if (best.matchClass === MatchClass.AMOUNT_MISMATCH) return 'AMOUNT_MISMATCH';
  if (best.matchClass === MatchClass.PARTIAL_MATCH) return 'PARTIAL';
  if (best.matchClass === MatchClass.EXACT_MATCH) return 'EXACT';
  return best.withinTolerance ? 'LIKELY' : 'DATE_MISMATCH';
}
