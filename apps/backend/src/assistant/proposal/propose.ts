// Proposes which bank debit paid which invoice (AI Assistant, docs/plan/phase-11).
// Pure and deterministic: same input, same proposals. It writes nothing; a person
// confirms in the Reconciliation screen. Scoring is the engine of docs/16
// (`scoreCandidate`), with the invoice standing in for a payment.
import { MatchClass } from '@prisma/client';
import { Money } from '../../common/money/money';
import {
  Candidate,
  classify,
  MatchPayment,
  MatchReason,
  MatchTxn,
  scoreCandidate,
} from '../../reconciliation/matching/score';

export interface ProposalInvoice {
  id: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  currency: string | null;
  total: Money | null;
  /** ISO dates found on the invoice (invoice date, due date). */
  dates: string[];
}

export interface InvoiceProposal {
  invoiceId: string;
  matchClass: MatchClass;
  bankTransactionId: string | null;
  score: number | null;
  reasons: MatchReason[];
  /** Another debit fits equally well; a person has to choose. */
  ambiguous: boolean;
  note: string;
}

export interface ProposalResult {
  proposals: InvoiceProposal[];
  /** Debits no invoice was proposed for, in input order. */
  unassignedDebitIds: string[];
}

/** Dates before any real invoice, so a missing date never earns date weight. */
const NO_DATE = '1900-01-01';
const SCORE_TIE = 0.01;

const RANK: Partial<Record<MatchClass, number>> = {
  [MatchClass.EXACT_MATCH]: 0,
  [MatchClass.PROBABLE_MATCH]: 1,
  [MatchClass.PARTIAL_MATCH]: 2,
  [MatchClass.AMOUNT_MISMATCH]: 3,
};

/**
 * An invoice has no payment reference, so the engine's "exact" (reference found)
 * becomes: exact amount and the invoice number in the bank text.
 */
export function classifyInvoice(candidate: Candidate): MatchClass {
  if (candidate.exactAmount && candidate.invoiceHit) {
    return MatchClass.EXACT_MATCH;
  }
  return classify({ ...candidate, referenceHit: false });
}

/** The invoice date closest to the debit; payments follow either date. */
function nearestDate(dates: string[], to: string): string | null {
  const valid = dates.filter((date) => !Number.isNaN(Date.parse(date)));
  if (!valid.length) return null;
  return valid.reduce((best, date) =>
    Math.abs(Date.parse(date) - Date.parse(to)) <
    Math.abs(Date.parse(best) - Date.parse(to))
      ? date
      : best,
  );
}

interface Pair {
  invoiceId: string;
  txnId: string;
  matchClass: MatchClass;
  candidate: Candidate;
  hasDate: boolean;
}

function skipReason(invoice: ProposalInvoice): string | null {
  if (!invoice.total) return 'The invoice total was not extracted';
  if (!invoice.currency) return 'The invoice currency was not extracted';
  return null;
}

function pairsFor(
  invoice: ProposalInvoice,
  debits: MatchTxn[],
  toleranceDays: number,
): Pair[] {
  const pairs: Pair[] = [];
  for (const debit of debits) {
    if (debit.currency !== invoice.currency) continue;
    const date = nearestDate(invoice.dates, debit.date);
    const payment: MatchPayment = {
      id: invoice.id,
      date: date ?? NO_DATE,
      remaining: invoice.total!,
      currency: invoice.currency,
      references: [],
      invoiceNumbers: invoice.invoiceNumber ? [invoice.invoiceNumber] : [],
      vendorName: invoice.vendorName,
    };
    const candidate = scoreCandidate(debit, payment, toleranceDays);
    const matchClass = classifyInvoice(candidate);
    if (matchClass === MatchClass.UNMATCHED) continue;
    pairs.push({
      invoiceId: invoice.id,
      txnId: debit.id,
      matchClass,
      candidate,
      hasDate: date !== null,
    });
  }
  return pairs;
}

const byStrength = (a: Pair, b: Pair) =>
  RANK[a.matchClass]! - RANK[b.matchClass]! ||
  b.candidate.score - a.candidate.score ||
  a.invoiceId.localeCompare(b.invoiceId) ||
  a.txnId.localeCompare(b.txnId);

const tied = (a: Pair, b: Pair) =>
  a.matchClass === b.matchClass &&
  Math.abs(a.candidate.score - b.candidate.score) < SCORE_TIE;

function describe(pair: Pair, ambiguous: boolean): string {
  if (ambiguous) {
    return 'More than one invoice or debit fits equally well; choose one in Reconciliation';
  }
  switch (pair.matchClass) {
    case MatchClass.EXACT_MATCH:
      return 'Exact amount and the invoice number appears in the bank text';
    case MatchClass.PROBABLE_MATCH:
      return 'Exact amount; confirm it is the same payment';
    case MatchClass.PARTIAL_MATCH:
      return 'The invoice number appears, but the debit is smaller than the invoice';
    default:
      return 'The invoice number appears, but the amount differs from the invoice';
  }
}

export function proposeInvoiceMatches(
  invoices: ProposalInvoice[],
  debits: MatchTxn[],
  toleranceDays: number,
): ProposalResult {
  const pairs = invoices
    .filter((invoice) => skipReason(invoice) === null)
    .flatMap((invoice) => pairsFor(invoice, debits, toleranceDays))
    .sort(byStrength);

  const takenInvoices = new Set<string>();
  const takenDebits = new Set<string>();
  const chosen = new Map<string, { pair: Pair; ambiguous: boolean }>();
  for (const pair of pairs) {
    if (takenInvoices.has(pair.invoiceId) || takenDebits.has(pair.txnId)) {
      continue;
    }
    // A competing pair that shares the invoice or the debit and ties on strength.
    const ambiguous = pairs.some(
      (other) =>
        other !== pair &&
        (other.invoiceId === pair.invoiceId || other.txnId === pair.txnId) &&
        tied(pair, other),
    );
    takenInvoices.add(pair.invoiceId);
    takenDebits.add(pair.txnId);
    chosen.set(pair.invoiceId, { pair, ambiguous });
  }

  const proposals = invoices.map((invoice): InvoiceProposal => {
    const hit = chosen.get(invoice.id);
    if (!hit) {
      return {
        invoiceId: invoice.id,
        matchClass: MatchClass.UNMATCHED,
        bankTransactionId: null,
        score: null,
        reasons: [],
        ambiguous: false,
        note: skipReason(invoice) ?? 'No bank debit fits this invoice',
      };
    }
    const { pair, ambiguous } = hit;
    // Never call a pair exact when another one fits equally well.
    const matchClass =
      ambiguous && pair.matchClass === MatchClass.EXACT_MATCH
        ? MatchClass.PROBABLE_MATCH
        : pair.matchClass;
    return {
      invoiceId: invoice.id,
      matchClass,
      bankTransactionId: pair.txnId,
      score: pair.candidate.score,
      reasons: pair.candidate.reasons.map((reason) =>
        reason.signal === 'date' && !pair.hasDate
          ? { ...reason, detail: 'The invoice has no date to compare' }
          : reason,
      ),
      ambiguous,
      note: describe(pair, ambiguous),
    };
  });

  return {
    proposals,
    unassignedDebitIds: debits
      .filter((debit) => !takenDebits.has(debit.id))
      .map((debit) => debit.id),
  };
}
