// How each fieldKey (contracts §8) is grouped and read.
import {
  DateOrder,
  parseAmount,
  parseCurrency,
  parseDate,
  parseNumber,
  RATE,
  Reading,
} from './value-parsers';

const GROUPS: Record<string, string> = {
  invoice: 'Invoice',
  vendor: 'Vendor',
  customer: 'Bill To',
  amount: 'Financial',
  tax: 'Financial',
};

/** Every fieldKey a person may correct or add (contracts §8). */
export const FIELD_KEYS: readonly string[] = [
  ...[
    'number',
    'date',
    'dueDate',
    'currency',
    'poNumber',
    'paymentTerms',
    'type',
  ].map((name) => `invoice.${name}`),
  ...['name', 'address', 'email', 'phone', 'gstin', 'taxRegNo'].map(
    (name) => `vendor.${name}`,
  ),
  ...['name', 'address', 'shipToAddress', 'gstin', 'taxId', 'contact'].map(
    (name) => `customer.${name}`,
  ),
  ...[
    'subtotal',
    'discount',
    'taxable',
    'shipping',
    'taxTotal',
    'total',
    'paid',
    'balanceDue',
  ].map((name) => `amount.${name}`),
  ...['cgst', 'sgst', 'igst', 'vat', 'other'].flatMap((kind) => [
    `tax.${kind}`,
    `tax.${kind}.rate`,
  ]),
];

export const fieldGroup = (fieldKey: string): string =>
  GROUPS[fieldKey.split('.')[0]] ?? 'Invoice';

export type ValueKind = 'text' | 'date' | 'currency' | 'amount' | 'rate';

/**
 * Words rather than codes: a name, an address or terms. A misread letter there is caught by
 * the confidence threshold; a misread digit in an amount, date or identifier is not.
 */
const FREE_TEXT = new Set([
  'vendor.name',
  'vendor.address',
  'customer.name',
  'customer.address',
  'customer.shipToAddress',
  'customer.contact',
  'invoice.paymentTerms',
  'invoice.type',
]);

export const isFreeText = (fieldKey: string): boolean =>
  FREE_TEXT.has(fieldKey);

export function valueKind(fieldKey: string): ValueKind {
  if (fieldKey === 'invoice.date' || fieldKey === 'invoice.dueDate') {
    return 'date';
  }
  if (fieldKey === 'invoice.currency') return 'currency';
  if (fieldKey.startsWith('tax.') && fieldKey.endsWith('.rate')) return 'rate';
  return /^(amount|tax)\./.test(fieldKey) ? 'amount' : 'text';
}

export interface ReadingContext {
  locale: string;
  dateOrder: DateOrder;
  /** Currency code the provider attached to the value, if any. */
  currency: string | null;
}

export function readValue(
  fieldKey: string,
  text: string,
  context: ReadingContext,
): Reading {
  switch (valueKind(fieldKey)) {
    case 'date':
      return parseDate(text, context.dateOrder);
    case 'currency':
      return parseCurrency(text, context.currency);
    case 'amount':
      return parseAmount(text, context.locale);
    case 'rate':
      return parseNumber(text, context.locale, RATE);
    case 'text':
      return { value: text.trim() || null, ambiguous: false };
  }
}
