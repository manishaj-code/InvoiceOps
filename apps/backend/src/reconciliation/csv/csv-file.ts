// Bytes → header row and records. Bank exports often start with account details,
// so the header is the first row that names a date and an amount column.
import { parse } from 'csv-parse/sync';
import { AppException } from '../../common/exceptions/app.exception';
import { columnsFor } from './mapping';
import type { CsvRecord } from './rows';

export const MAX_CSV_BYTES = 5 * 1024 * 1024;
export const MAX_CSV_ROWS = 10_000;
const HEADER_SEARCH_ROWS = 10;
const MAX_RECORD_CHARS = 20_000;

export interface CsvFile {
  headers: string[];
  records: CsvRecord[];
}

const unreadable = (message: string) =>
  new AppException('UNSUPPORTED_MEDIA_TYPE', message);
const invalid = (message: string) =>
  new AppException('VALIDATION_FAILED', message);

function looksLikeHeader(row: string[]): boolean {
  const found = columnsFor(row);
  return Boolean(found.date && (found.amount || found.debit || found.credit));
}

export function readCsv(buffer: Buffer): CsvFile {
  const text = buffer.toString('utf8');
  // U+FFFD marks bytes that are not UTF-8; NUL means a binary or UTF-16 file.
  if (text.includes('\u0000') || text.includes('�')) {
    throw unreadable(
      'The file is not a UTF-8 CSV. Save it as "CSV UTF-8" and try again',
    );
  }
  let lines: string[][];
  try {
    lines = parse(text, {
      bom: true,
      relax_column_count: true,
      skip_empty_lines: true,
      skip_records_with_empty_values: true,
      max_record_size: MAX_RECORD_CHARS,
      to: MAX_CSV_ROWS + HEADER_SEARCH_ROWS + 1,
    });
  } catch {
    throw unreadable('The file is not a well-formed CSV');
  }
  const found = lines.slice(0, HEADER_SEARCH_ROWS).findIndex(looksLikeHeader);
  const headerAt = found < 0 ? 0 : found;
  const headers = (lines[headerAt] ?? []).map((header) => header.trim());
  const rows = lines.slice(headerAt + 1);
  if (headers.length < 2 || !rows.length) {
    throw invalid('The file needs a header row and at least one data row');
  }
  if (rows.length > MAX_CSV_ROWS) {
    throw invalid(`A statement can have at most ${MAX_CSV_ROWS} rows`);
  }
  const named = headers.filter(Boolean);
  if (new Set(named).size !== named.length) {
    throw invalid('Two columns have the same name');
  }
  return {
    headers: named,
    records: rows.map((row, index) => ({
      rowNumber: index + 1,
      cells: Object.fromEntries(
        headers.flatMap((header, column) =>
          header ? [[header, row[column] ?? '']] : [],
        ),
      ),
    })),
  };
}
