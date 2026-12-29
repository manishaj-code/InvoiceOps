// Deterministic readings of printed values. Each parser returns a canonical
// string or null; nothing is guessed, and an ambiguous reading is marked.
import { Money } from '../../common/money/money';

export interface Reading {
  value: string | null;
  /** The text also allows another reading, so a person should confirm it. */
  ambiguous: boolean;
}

export type DateOrder = 'DMY' | 'MDY';

const none: Reading = { value: null, ambiguous: false };
const read = (value: string, ambiguous = false): Reading => ({
  value,
  ambiguous,
});

export const dateOrder = (locale: string): DateOrder =>
  locale === 'en-US' ? 'MDY' : 'DMY';

/** Precision of the column a number is stored in: NUMERIC(digits, scale). */
export interface NumberColumn {
  integerDigits: number;
  scale: number;
}
export const AMOUNT: NumberColumn = { integerDigits: 16, scale: 2 };
export const UNIT_VALUE: NumberColumn = { integerDigits: 14, scale: 4 };
export const RATE: NumberColumn = { integerDigits: 5, scale: 4 };

const CURRENCY_MARKS = /(?<![A-Z])(RS\.?|[A-Z]{3})(?![A-Z])|[₹€£¥$%]/gi;
// Plain digits, 3-digit groups (1,234,567) or Indian groups (1,18,000).
const GROUPED = /^(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})+,\d{3}|\d+)(\.\d+)?$/;

function usesDecimalComma(locale: string): boolean {
  return new Intl.NumberFormat(locale).format(1.5).includes(',');
}

export function parseNumber(
  text: string,
  locale: string,
  column: NumberColumn,
): Reading {
  let body = text.replace(CURRENCY_MARKS, '').replace(/\s/g, '');
  const negative = /^-/.test(body) || /^\(.*\)$/.test(body);
  body = body.replace(/^-|^\(|\)$/g, '');
  if (usesDecimalComma(locale)) {
    body = body.replace(/[.,]/g, (mark) => (mark === ',' ? '.' : ','));
  }
  if (!GROUPED.test(body)) return none;

  const [integer, fraction = ''] = body.replace(/,/g, '').split('.');
  const whole = integer.replace(/^0+(?=\d)/, '');
  const decimals = fraction.replace(/0+$/, '');
  // Storing would round or overflow, which changes what the document says.
  if (whole.length > column.integerDigits || decimals.length > column.scale) {
    return none;
  }
  const shown = fraction.slice(0, column.scale);
  const unsigned = shown ? `${whole}.${shown}` : whole;
  return read(negative ? `-${unsigned}` : unsigned);
}

/** Amounts are stored and returned with two decimals. */
export function parseAmount(text: string, locale: string): Reading {
  const parsed = parseNumber(text, locale, AMOUNT);
  return parsed.value === null
    ? parsed
    : read(Money.parse(parsed.value).toString());
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/;
const DAY_MONTH =
  /\b(\d{1,2})(?:st|nd|rd|th)?[\s/.-]+([A-Za-z]{3,9})\.?,?[\s/.-]+(\d{4})\b/;
const MONTH_DAY =
  /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/;
const NUMERIC = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/;

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real && month >= 1 ? date.toISOString().slice(0, 10) : null;
}

const monthOf = (name: string) =>
  MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** Two-digit years are not read: the century would be an assumption. */
export function parseDate(text: string, order: DateOrder): Reading {
  const exact = (value: string | null) => (value ? read(value) : none);
  let match = ISO.exec(text);
  if (match) return exact(isoDate(+match[1], +match[2], +match[3]));
  match = DAY_MONTH.exec(text);
  if (match) return exact(isoDate(+match[3], monthOf(match[2]), +match[1]));
  match = MONTH_DAY.exec(text);
  if (match) return exact(isoDate(+match[3], monthOf(match[1]), +match[2]));
  match = NUMERIC.exec(text);
  if (!match) return none;

  const [first, second, year] = [+match[1], +match[2], +match[3]];
  const dayFirst = isoDate(year, second, first);
  const monthFirst = isoDate(year, first, second);
  const preferred = order === 'DMY' ? dayFirst : monthFirst;
  const value = preferred ?? dayFirst ?? monthFirst;
  if (!value) return none;
  return read(
    value,
    Boolean(dayFirst && monthFirst && dayFirst !== monthFirst),
  );
}

const CODES: ReadonlySet<string> = new Set(Intl.supportedValuesOf('currency'));
const SYMBOLS: [RegExp, string][] = [
  [/₹|(?<![A-Z])RS\.?(?![A-Z])/i, 'INR'],
  [/€/, 'EUR'],
  [/£/, 'GBP'],
];

/** "$" alone names several currencies, so only the provider's code settles it. */
export function parseCurrency(
  text: string,
  providerCode: string | null = null,
): Reading {
  const printed = text.trim().toUpperCase();
  if (CODES.has(printed)) return read(printed);
  const symbol = SYMBOLS.find(([pattern]) => pattern.test(text));
  if (symbol) return read(symbol[1]);
  return providerCode && CODES.has(providerCode) ? read(providerCode) : none;
}
