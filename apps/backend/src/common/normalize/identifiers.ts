// Comparison keys for duplicate detection and party matching (docs/14). Stored in
// Invoice.invoiceNumberNorm and Vendor/Customer.normalizedName; never displayed.
const LEGAL_SUFFIXES: ReadonlySet<string> = new Set([
  'co',
  'company',
  'corp',
  'corporation',
  'inc',
  'incorporated',
  'limited',
  'llc',
  'llp',
  'ltd',
  'plc',
  'private',
  'pvt',
]);

/** Uppercase, without punctuation, spaces or leading zeros. */
export function normalizeInvoiceNumber(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/^0+(?=.)/, '');
}

/** Lowercase, without punctuation or trailing legal suffixes. */
export function normalizeName(value: string): string {
  const words = value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ');
  while (words.length > 1 && LEGAL_SUFFIXES.has(words[words.length - 1])) {
    words.pop();
  }
  return words.join(' ');
}
