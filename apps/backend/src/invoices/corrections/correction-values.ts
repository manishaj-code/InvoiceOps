// What a typed correction means: each value in its canonical stored form, and
// which fields and lines actually change. Nothing is read by locale here; the
// API takes plain decimals, ISO dates and ISO currency codes (docs/09).
import { AppException } from '../../common/exceptions/app.exception';
import { valueKind } from '../../extraction/persistence/field-catalogue';
import {
  AMOUNT,
  NumberColumn,
  parseAmount,
  parseCurrency,
  parseDate,
  parseNumber,
  RATE,
  UNIT_VALUE,
} from '../../extraction/persistence/value-parsers';

const PLAIN_DECIMAL = /^-?\d+(\.\d+)?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CANONICAL_LOCALE = 'en-US';

export const LINE_KEYS = [
  'description',
  'unit',
  'quantity',
  'unitPrice',
  'discount',
  'taxRate',
  'taxAmount',
  'lineTotal',
] as const;
type LineKey = (typeof LINE_KEYS)[number];
export type LineValues = Record<LineKey, string | null>;

const LINE_NUMBERS: Partial<Record<LineKey, NumberColumn>> = {
  quantity: UNIT_VALUE,
  unitPrice: UNIT_VALUE,
  discount: AMOUNT,
  taxRate: RATE,
  taxAmount: AMOUNT,
  lineTotal: AMOUNT,
};

const invalid = (field: string, message: string) =>
  new AppException('VALIDATION_FAILED', 'Request validation failed', [
    { field, messages: [message] },
  ]);

function number(field: string, text: string, column: NumberColumn): string {
  const plain = PLAIN_DECIMAL.test(text);
  const read = !plain
    ? null
    : column === AMOUNT
      ? parseAmount(text, CANONICAL_LOCALE).value
      : parseNumber(text, CANONICAL_LOCALE, column).value;
  if (read === null) {
    throw invalid(
      field,
      `Enter a number with a dot for decimals, at most ${column.scale} decimal places`,
    );
  }
  return read;
}

export function fieldValue(fieldKey: string, input: string | null) {
  const text = input?.trim();
  if (!text) return null;
  switch (valueKind(fieldKey)) {
    case 'amount':
      return number(fieldKey, text, AMOUNT);
    case 'rate':
      return number(fieldKey, text, RATE);
    case 'date': {
      const date = ISO_DATE.test(text) ? parseDate(text, 'DMY').value : null;
      if (!date) throw invalid(fieldKey, 'Enter a real date as YYYY-MM-DD');
      return date;
    }
    case 'currency': {
      const code = parseCurrency(text.toUpperCase()).value;
      if (!code || text.length !== 3) {
        throw invalid(fieldKey, 'Enter a three-letter currency code');
      }
      return code;
    }
    case 'text':
      return text;
  }
}

export interface FieldChange {
  fieldKey: string;
  /** Null when the invoice had no row for this field yet. */
  id: string | null;
  previousValue: string | null;
  newValue: string | null;
  reason: string | null;
}

export function planFields(
  existing: { id: string; fieldKey: string; currentValue: string | null }[],
  requested: { fieldKey: string; value: string | null; reason?: string }[],
): FieldChange[] {
  const byKey = new Map(existing.map((field) => [field.fieldKey, field]));
  const seen = new Set<string>();
  return requested.flatMap(({ fieldKey, value, reason }) => {
    if (seen.has(fieldKey)) throw invalid(fieldKey, 'Listed twice');
    seen.add(fieldKey);
    const row = byKey.get(fieldKey);
    const previousValue = row?.currentValue ?? null;
    const newValue = fieldValue(fieldKey, value);
    if (newValue === previousValue) return [];
    return [
      {
        fieldKey,
        id: row?.id ?? null,
        previousValue,
        newValue,
        reason: reason?.trim() || null,
      },
    ];
  });
}

export interface PlannedLine {
  lineNo: number;
  /** The stored line this one continues, if any. */
  id: string | null;
  values: LineValues;
  /** New, or any value differs from the stored one. */
  edited: boolean;
}

export interface LinePlan {
  lines: PlannedLine[];
  changed: boolean;
}

function lineValues(index: number, input: Partial<LineValues>): LineValues {
  const entries = LINE_KEYS.map((key) => {
    const text = input[key]?.trim() || null;
    const column = LINE_NUMBERS[key];
    return [
      key,
      text && column ? number(`lineItems.${index}.${key}`, text, column) : text,
    ];
  });
  const values = Object.fromEntries(entries) as LineValues;
  if (LINE_KEYS.every((key) => values[key] === null)) {
    throw invalid(`lineItems.${index}`, 'A line needs at least one value');
  }
  return values;
}

/** Numbers are compared by value, so "2" and "2.0000" are the same. */
function sameValue(key: LineKey, a: string | null, b: string | null) {
  if (a === null || b === null || !LINE_NUMBERS[key]) return a === b;
  const trim = (value: string) =>
    value.includes('.') ? value.replace(/\.?0+$/, '') : value;
  return trim(a) === trim(b);
}

/**
 * `requested` is the whole list in order: lines are renumbered 1..n, stored
 * lines left out are removed and entries without an id are added.
 */
export function planLines(
  existing: (LineValues & { id: string; lineNo: number })[],
  requested: (Partial<LineValues> & { id?: string })[],
): LinePlan {
  const byId = new Map(existing.map((line) => [line.id, line]));
  const used = new Set<string>();
  const lines = requested.map((input, index): PlannedLine => {
    const lineNo = index + 1;
    const stored = input.id ? byId.get(input.id) : undefined;
    if (input.id && (!stored || used.has(input.id))) {
      throw invalid(`lineItems.${index}.id`, 'Not a line of this invoice');
    }
    if (input.id) used.add(input.id);
    const values = lineValues(index, input);
    const edited =
      !stored ||
      LINE_KEYS.some((key) => !sameValue(key, stored[key], values[key]));
    return { lineNo, id: stored?.id ?? null, values, edited };
  });
  const changed =
    lines.length !== existing.length ||
    lines.some(
      (line) => line.edited || byId.get(line.id!)?.lineNo !== line.lineNo,
    );
  return { lines, changed };
}
