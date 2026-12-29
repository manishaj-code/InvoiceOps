// Decides whether two invoices look like the same one (docs/14). Pure. The same
// file (EXACT_DOCUMENT) is found by checksum at upload, not here.
import { Money } from '../common/money/money';
import { levenshteinRatio, nameSimilarity } from './similarity';

export const POTENTIAL_WINDOW_DAYS = 7;
export const NUMBER_SIMILARITY = 0.85;
export const NAME_SIMILARITY = 0.8;

export interface Comparable {
  vendorId: string | null;
  /** normalizeName() of the vendor name, or null. */
  vendorName: string | null;
  vendorGstin: string | null;
  numberNorm: string | null;
  /** Decimal string, or null. */
  total: string | null;
  currency: string | null;
  /** YYYY-MM-DD, or null. */
  date: string | null;
}

export interface Reason {
  signal: string;
  detail: string;
  weight: number;
}

export interface Match {
  kind: 'EXACT_INVOICE' | 'POTENTIAL';
  score: number;
  reasons: Reason[];
}

const both = <T>(a: T | null, b: T | null): boolean => !!a && !!b;

function sameVendor(a: Comparable, b: Comparable): boolean {
  if (both(a.vendorId, b.vendorId) && a.vendorId === b.vendorId) return true;
  if (both(a.vendorGstin, b.vendorGstin) && a.vendorGstin === b.vendorGstin) {
    return true;
  }
  // Two different master records are two different vendors.
  if (both(a.vendorId, b.vendorId)) return false;
  return both(a.vendorName, b.vendorName) && a.vendorName === b.vendorName;
}

/** 'unknown' when either side lacks an amount. */
function compareTotals(a: Comparable, b: Comparable) {
  if (a.total === null || b.total === null) return 'unknown';
  if (both(a.currency, b.currency) && a.currency !== b.currency) {
    return 'different';
  }
  return Money.parse(a.total).eq(Money.parse(b.total)) ? 'same' : 'different';
}

function daysApart(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

const reason = (signal: string, detail: string, weight: number): Reason => ({
  signal,
  detail,
  weight,
});

function match(kind: Match['kind'], reasons: Reason[]): Match {
  const total = reasons.reduce((sum, item) => sum + item.weight, 0);
  return { kind, score: Math.min(1, Number(total.toFixed(4))), reasons };
}

export function scorePair(a: Comparable, b: Comparable): Match | null {
  const vendor = sameVendor(a, b);
  const totals = compareTotals(a, b);
  const number = both(a.numberNorm, b.numberNorm)
    ? a.numberNorm === b.numberNorm
    : false;

  if (vendor && number) {
    if (totals === 'different') {
      return match('POTENTIAL', [
        reason('SAME_VENDOR', 'Same vendor', 0.4),
        reason('SAME_NUMBER', 'Same invoice number', 0.3),
        reason('DIFFERENT_TOTAL', 'The totals differ', 0),
      ]);
    }
    const identical = totals === 'same' && !!a.date && a.date === b.date;
    return match('EXACT_INVOICE', [
      reason('SAME_VENDOR', 'Same vendor', 0.45),
      reason('SAME_NUMBER', 'Same invoice number', 0.5),
      ...(identical
        ? [reason('SAME_TOTAL_AND_DATE', 'Same total and date', 0.05)]
        : []),
    ]);
  }

  if (totals !== 'same') return null;

  if (vendor) {
    const days = daysApart(a.date, b.date);
    if (days === null || days > POTENTIAL_WINDOW_DAYS) return null;
    if (!both(a.numberNorm, b.numberNorm)) return null;
    const ratio = levenshteinRatio(a.numberNorm!, b.numberNorm!);
    if (ratio < NUMBER_SIMILARITY) return null;
    return match('POTENTIAL', [
      reason('SAME_VENDOR', 'Same vendor', 0.3),
      reason('SAME_TOTAL', 'Same total amount', 0.2),
      reason('NEAR_DATE', `Invoice dates ${days} day(s) apart`, 0.1),
      reason(
        'SIMILAR_NUMBER',
        `Invoice numbers are ${Math.round(ratio * 100)}% alike`,
        Number((0.3 * ratio).toFixed(4)),
      ),
    ]);
  }

  if (!number) return null;
  const similarity = nameSimilarity(a.vendorName ?? '', b.vendorName ?? '');
  if (similarity < NAME_SIMILARITY) return null;
  return match('POTENTIAL', [
    reason(
      'SIMILAR_VENDOR',
      `Vendor names are ${Math.round(similarity * 100)}% alike`,
      Number((0.3 * similarity).toFixed(4)),
    ),
    reason('SAME_NUMBER', 'Same invoice number', 0.3),
    reason('SAME_TOTAL', 'Same total amount', 0.2),
  ]);
}
