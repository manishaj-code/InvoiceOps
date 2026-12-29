// Totals and file formats. Money stays a decimal string from database to file.
import ExcelJS from 'exceljs';
import { Money } from '../common/money/money';
import type { ReportColumn, ReportRow } from './report.types';

export interface CurrencyTotal {
  currency: string | null;
  values: Record<string, string>;
}

/** Money columns added up per currency; currencies are never combined. */
export function totalsOf(
  columns: readonly ReportColumn[],
  rows: readonly ReportRow[],
): CurrencyTotal[] {
  const keys = columns.filter((c) => c.type === 'money').map((c) => c.key);
  if (!keys.length) return [];
  const totals = new Map<string | null, Money[]>();
  for (const row of rows) {
    // A row without amounts must not open an empty currency group.
    if (keys.every((key) => typeof row[key] !== 'string')) continue;
    const currency = typeof row.currency === 'string' ? row.currency : null;
    const sums = totals.get(currency) ?? keys.map(() => Money.zero());
    keys.forEach((key, index) => {
      const value = row[key];
      if (typeof value === 'string') {
        sums[index] = sums[index].add(Money.parse(value));
      }
    });
    totals.set(currency, sums);
  }
  return [...totals.entries()]
    .sort(([a], [b]) => (a ?? '').localeCompare(b ?? ''))
    .map(([currency, sums]) => ({
      currency,
      values: Object.fromEntries(
        keys.map((key, index) => [key, sums[index].toString()]),
      ),
    }));
}

// A leading tab or return reaches the same formula parser.
const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/** Stops a spreadsheet reading imported text as a formula (docs/20). */
export function neutralise(value: string): string {
  return FORMULA_START.test(value) && !PLAIN_NUMBER.test(value)
    ? `'${value}`
    : value;
}

/** A cell value as written to a file: text is made safe against formulas. */
export const cell = (value: ReportRow[string] | undefined) =>
  typeof value === 'string' ? neutralise(value) : (value ?? null);

const csvField = (value: string | number | null) => {
  const field = value === null ? '' : String(value);
  return /[",\r\n]/.test(field) ? `"${field.replaceAll('"', '""')}"` : field;
};

export function toCsv(
  columns: readonly ReportColumn[],
  rows: readonly ReportRow[],
): Buffer {
  const lines = [
    columns.map((column) => csvField(column.label)),
    ...rows.map((row) => columns.map((c) => csvField(cell(row[c.key])))),
  ].map((fields) => fields.join(','));
  // The byte-order mark makes Excel read the file as UTF-8.
  return Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

export async function toXlsx(
  title: string,
  columns: readonly ReportColumn[],
  rows: readonly ReportRow[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(title.slice(0, 31));
  sheet.columns = columns.map((column) => ({
    header: column.label,
    key: column.key,
    width: column.type === 'text' ? 24 : 16,
    style:
      column.type === 'money'
        ? { alignment: { horizontal: 'right' as const } }
        : {},
  }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    sheet.addRow(columns.map((column) => cell(row[column.key])));
  }

  const totals = totalsOf(columns, rows);
  if (totals.length) {
    const money = columns.filter((column) => column.type === 'money');
    const summary = workbook.addWorksheet('Totals');
    summary.addRow(['Currency', ...money.map((column) => column.label)]);
    summary.getRow(1).font = { bold: true };
    for (const total of totals) {
      summary.addRow([
        cell(total.currency),
        ...money.map((column) => total.values[column.key]),
      ]);
    }
    summary.columns.forEach((column) => (column.width = 16));
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
