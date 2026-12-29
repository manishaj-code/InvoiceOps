// Date and amount text from bank files (docs/16 Import). The date format is
// chosen by the user; nothing here guesses between day-first and month-first.
import { Money } from '../../common/money/money';

export const DATE_FORMATS = [
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD-MM-YYYY',
  'DD-MMM-YYYY',
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

const PATTERNS: Record<
  DateFormat,
  { regex: RegExp; order: [number, number, number] }
> = {
  // order = capture group of year, month, day
  'YYYY-MM-DD': { regex: /^(\d{4})-(\d{1,2})-(\d{1,2})$/, order: [1, 2, 3] },
  'DD/MM/YYYY': { regex: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: [3, 2, 1] },
  'MM/DD/YYYY': { regex: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: [3, 1, 2] },
  'DD-MM-YYYY': { regex: /^(\d{1,2})-(\d{1,2})-(\d{4})$/, order: [3, 2, 1] },
  'DD-MMM-YYYY': {
    regex: /^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{4})$/,
    order: [3, 2, 1],
  },
};

/** ISO date, or null when the text is not a real date in that format. */
export function parseBankDate(text: string, format: DateFormat): string | null {
  const { regex, order } = PATTERNS[format];
  const match = regex.exec(text.trim());
  if (!match) return null;
  const [year, monthText, day] = order.map((group) => match[group]);
  const month =
    format === 'DD-MMM-YYYY'
      ? MONTHS.indexOf(monthText.toLowerCase()) + 1
      : Number(monthText);
  const iso = `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso)
    ? iso
    : null;
}

/** Plain digits, or comma groups as in 1,234,567 and 12,34,567. */
const UNSIGNED = /^(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d{1,2})?$/;
const MAX_INTEGER_DIGITS = 16;

/**
 * Accepts thousands separators, a leading currency symbol, a minus sign and
 * accountants' parentheses. Null when the text is not such an amount.
 */
export function parseBankAmount(text: string): Money | null {
  let value = text.trim();
  let negative = false;
  const wrapped = /^\((.*)\)$/.exec(value);
  if (wrapped) {
    negative = true;
    value = wrapped[1].trim();
  }
  value = value.replace(/^([+-]?)\s*[$€£₹]\s*/, '$1');
  const sign = /^[+-]/.exec(value)?.[0];
  if (sign) {
    if (wrapped) return null;
    negative = sign === '-';
    value = value.slice(1).trim();
  }
  if (!UNSIGNED.test(value)) return null;
  const plain = value.replace(/,/g, '');
  if (plain.split('.')[0].length > MAX_INTEGER_DIGITS) return null;
  const amount = Money.parse(plain);
  return negative ? Money.zero().sub(amount) : amount;
}
