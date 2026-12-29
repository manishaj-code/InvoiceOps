// Scoring of one bank debit against one recorded payment (docs/16). Pure: the
// services decide which pairs are eligible and hold the locks.
import { MatchClass } from '@prisma/client';
import { normalizeName } from '../../common/normalize/identifiers';
import { Money } from '../../common/money/money';
import { MATCHING } from '../matching.config';

export interface MatchTxn {
  id: string;
  /** ISO date. */
  date: string;
  /** Positive: the money that left the account and is not matched yet. */
  amount: Money;
  currency: string;
  description: string;
  reference: string;
}

export interface MatchPayment {
  id: string;
  /** Named in reasons about several payments. */
  paymentNumber?: string;
  /** ISO date. */
  date: string;
  /** What is not matched to a bank row yet. */
  remaining: Money;
  currency: string;
  /** Payment reference and bank reference. */
  references: string[];
  invoiceNumbers: string[];
  vendorName: string | null;
}

export interface MatchReason {
  signal: 'reference' | 'invoiceNumber' | 'amount' | 'vendor' | 'date';
  matched: boolean;
  weight: number;
  /** The most this signal can earn, so the score can be read out of 100. */
  max: number;
  detail: string;
}

export interface Candidate {
  paymentId: string;
  score: number;
  reasons: MatchReason[];
  referenceHit: boolean;
  invoiceHit: boolean;
  /** The payment's vendor name appears in the bank text. */
  vendorHit: boolean;
  exactAmount: boolean;
  withinTolerance: boolean;
  /** Transaction amount compared with the payment's remainder: -1, 0 or 1. */
  amountRelation: number;
}

const squash = (value: string) =>
  value.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');

export function dayDifference(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

/**
 * An identifier is found only as whole words of the text, however it is
 * punctuated: INV-100 is in "inv 100" and "INV100", never in "INV-1001".
 */
export function containsIdentifier(text: string, identifier: string): boolean {
  const key = squash(identifier);
  if (key.length < MATCHING.minIdentifierLength) return false;
  const words = text.split(/[^\p{L}\p{N}]+/u).map(squash);
  return words.some((_, start) => {
    let joined = '';
    for (let end = start; end < words.length; end += 1) {
      joined += words[end];
      if (joined.length >= key.length) return joined === key;
    }
    return false;
  });
}

function findIn(txn: MatchTxn, identifiers: string[]): string | undefined {
  return identifiers.find(
    (identifier) =>
      containsIdentifier(txn.reference, identifier) ||
      containsIdentifier(txn.description, identifier),
  );
}

export function vendorTokens(
  description: string,
  vendorName: string | null,
): string[] {
  if (!vendorName) return [];
  const words = new Set(normalizeName(description).split(' '));
  const generic: readonly string[] = MATCHING.genericVendorWords;
  return normalizeName(vendorName)
    .split(' ')
    .filter(
      (token) =>
        token.length >= MATCHING.minVendorTokenLength &&
        !generic.includes(token) &&
        words.has(token),
    );
}

export function scoreCandidate(
  txn: MatchTxn,
  payment: MatchPayment,
  toleranceDays: number,
): Candidate {
  const { weights } = MATCHING;
  const reference = findIn(txn, payment.references);
  const invoiceNumber = findIn(txn, payment.invoiceNumbers);
  const amountRelation = txn.amount.cmp(payment.remaining);
  const tokens = vendorTokens(txn.description, payment.vendorName);
  const days = dayDifference(txn.date, payment.date);
  const withinTolerance = days <= toleranceDays;
  const dateWeight = withinTolerance
    ? weights.date * (1 - days / (toleranceDays + 1))
    : 0;

  const reason = (
    signal: MatchReason['signal'],
    weight: number,
    detail: string,
  ): MatchReason => ({
    signal,
    matched: weight > 0,
    weight: Math.round(weight * 100) / 100,
    max: weights[signal],
    detail,
  });
  const gap = txn.amount.sub(payment.remaining);
  const difference =
    amountRelation < 0
      ? `${Money.zero().sub(gap).toString()} ${txn.currency} less`
      : `${gap.toString()} ${txn.currency} more`;

  const reasons = [
    reason(
      'reference',
      reference ? weights.reference : 0,
      reference
        ? `Payment reference ${reference} appears in the bank text`
        : 'No payment reference found in the bank text',
    ),
    reason(
      'invoiceNumber',
      invoiceNumber ? weights.invoiceNumber : 0,
      invoiceNumber
        ? `Invoice number ${invoiceNumber} appears in the bank text`
        : 'No invoice number found in the bank text',
    ),
    reason(
      'amount',
      amountRelation === 0 ? weights.amount : 0,
      amountRelation === 0
        ? `Amounts are equal: ${txn.amount.toString()} ${txn.currency}`
        : `Bank ${txn.amount.toString()}, payment ${payment.remaining.toString()} ${txn.currency}: the bank row is ${difference}`,
    ),
    reason(
      'vendor',
      tokens.length ? weights.vendor : 0,
      tokens.length
        ? `Vendor name matches: ${tokens.join(', ')}`
        : 'Vendor name not found in the description',
    ),
    reason(
      'date',
      dateWeight,
      `Bank ${txn.date}, payment ${payment.date}: ${days} day(s) apart; tolerance ${toleranceDays}`,
    ),
  ];

  const score = reasons.reduce((sum, item) => sum + item.weight, 0);
  return {
    paymentId: payment.id,
    score: Math.round(score * 100) / 100,
    reasons,
    referenceHit: Boolean(reference),
    invoiceHit: Boolean(invoiceNumber),
    vendorHit: tokens.length > 0,
    exactAmount: amountRelation === 0,
    withinTolerance,
    amountRelation,
  };
}

export function classify(candidate: Candidate): MatchClass {
  const identified = candidate.referenceHit || candidate.invoiceHit;
  if (candidate.exactAmount) {
    if (candidate.referenceHit) return MatchClass.EXACT_MATCH;
    // An exact amount that also names the invoice or the vendor is worth a
    // person's look even when the dates are far apart; the date gap is shown
    // in the reasons and the person decides.
    const probable =
      candidate.withinTolerance ||
      candidate.score >= MATCHING.probableMinScore ||
      candidate.invoiceHit ||
      candidate.vendorHit;
    return probable ? MatchClass.PROBABLE_MATCH : MatchClass.UNMATCHED;
  }
  if (!identified) return MatchClass.UNMATCHED;
  return candidate.amountRelation < 0
    ? MatchClass.PARTIAL_MATCH
    : MatchClass.AMOUNT_MISMATCH;
}
