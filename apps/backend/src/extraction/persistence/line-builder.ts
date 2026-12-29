// Builds InvoiceLineItem values from provider cells and normalised line values.
import type { FieldSource } from '@prisma/client';
import type { ExpenseResult } from '../contracts';
import type { BuildContext } from './field-builder';
import { Box, unionOnFirstPage } from './geometry';
import type { StoredNormalization } from './normalization.schema';
import { providerFieldSource } from './provider-source';
import {
  AMOUNT,
  NumberColumn,
  parseNumber,
  RATE,
  UNIT_VALUE,
} from './value-parsers';

const NUMERIC: Record<string, NumberColumn> = {
  quantity: UNIT_VALUE,
  unitPrice: UNIT_VALUE,
  discount: AMOUNT,
  taxRate: RATE,
  taxAmount: AMOUNT,
  lineTotal: AMOUNT,
};
const CELL_NAMES: Record<string, string> = {
  ITEM: 'description',
  QUANTITY: 'quantity',
  UNIT_PRICE: 'unitPrice',
  PRICE: 'lineTotal',
  // Column types the local pipeline reads itself; AWS never reports them.
  UNIT: 'unit',
  DISCOUNT: 'discount',
  TAX_RATE: 'taxRate',
  TAX_AMOUNT: 'taxAmount',
};

export interface BuiltLine {
  lineNo: number;
  description: string | null;
  unit: string | null;
  quantity: string | null;
  unitPrice: string | null;
  discount: string | null;
  taxRate: string | null;
  taxAmount: string | null;
  lineTotal: string | null;
  page: number | null;
  bbox: Box | null;
  confidence: number | null;
  cells: ExpenseResult['lineItems'][number]['cells'];
  source: FieldSource;
  reviewRequired: boolean;
}

/** OCR can misread a digit with a high score, so a recognised number is always checked. */
function recognisedNumbers(cells: ExpenseResult['lineItems'][number]['cells']) {
  return cells.some(
    (cell) => cell.origin === 'OCR' && NUMERIC[CELL_NAMES[cell.type] ?? ''],
  );
}

export function buildLines(
  result: ExpenseResult,
  normalization: StoredNormalization | null,
  context: BuildContext,
): BuiltLine[] {
  const normalizedLines = new Map(
    (normalization?.lineItems ?? []).map((line) => [line.lineNo, line]),
  );
  return result.lineItems.map(({ lineNo, cells }) => {
    const normalized = normalizedLines.get(lineNo);
    const flagged = normalized?.reviewRequired ?? false;
    let source: FieldSource = providerFieldSource(result.providerMode);
    let unreadable = false;

    const value = (name: string): string | null => {
      const column = NUMERIC[name];
      const printed = cells.find((c) => CELL_NAMES[c.type] === name)?.rawText;
      const read = (text: string | null | undefined, locale: string) => {
        if (!text) return null;
        return column
          ? parseNumber(text, locale, column).value
          : text.replace(/\s+/g, ' ').trim();
      };
      const parsed = read(printed, context.locale);
      const proposed = flagged ? null : read(normalized?.fields[name], 'en-US');
      if (proposed !== null && proposed !== parsed) source = 'BEDROCK';
      const result = proposed ?? parsed;
      if (printed && result === null) unreadable = true;
      return result;
    };

    const values = {
      description: value('description'),
      unit: value('unit'),
      quantity: value('quantity'),
      unitPrice: value('unitPrice'),
      discount: value('discount'),
      taxRate: value('taxRate'),
      taxAmount: value('taxAmount'),
      lineTotal: value('lineTotal'),
    };
    const area = unionOnFirstPage(cells);
    const scores = cells
      .map((cell) => cell.confidence)
      .filter((score): score is number => score !== null);
    // The weakest cell: a reported value, never an average.
    const confidence = scores.length ? Math.min(...scores) : null;
    return {
      lineNo,
      ...values,
      page: area?.page ?? cells[0]?.page ?? null,
      bbox: area?.bbox ?? null,
      confidence,
      cells,
      source,
      reviewRequired:
        flagged ||
        unreadable ||
        recognisedNumbers(cells) ||
        (confidence !== null && confidence < context.confidenceLow),
    };
  });
}
