import type { ColumnField, ColumnMapping } from '@/types/reconciliation';

export const COLUMN_LABELS: readonly (readonly [ColumnField, string])[] = [
  ['date', 'Date column'],
  ['description', 'Description column'],
  ['reference', 'Reference column'],
  ['debit', 'Debit (money out) column'],
  ['credit', 'Credit (money in) column'],
  ['amount', 'Single amount column'],
  ['currency', 'Currency column'],
  ['externalTxnId', 'Bank transaction ID column'],
];

/** Empty choices are dropped, so the request holds only what was mapped. */
export function cleanMapping(mapping: ColumnMapping): ColumnMapping {
  const cleaned = Object.fromEntries(
    Object.entries(mapping).filter(([, value]) => value),
  ) as ColumnMapping;
  if (!cleaned.amount) delete cleaned.amountSignMeaning;
  return cleaned;
}

/** Why the mapping cannot be used yet; the API applies the same rules. */
export function mappingProblem(mapping: ColumnMapping): string | null {
  if (!mapping.date) return 'Choose the date column.';
  if (!mapping.dateFormat) return 'Choose how the dates are written.';
  const split = Boolean(mapping.debit || mapping.credit);
  if (split === Boolean(mapping.amount)) {
    return 'Map either a single amount column or debit and credit columns.';
  }
  if (mapping.amount && !mapping.amountSignMeaning) {
    return 'Say what the sign of the amount means.';
  }
  if (mapping.defaultCurrency && !/^[A-Z]{3}$/.test(mapping.defaultCurrency)) {
    return 'Use a three-letter currency code such as USD.';
  }
  return null;
}
