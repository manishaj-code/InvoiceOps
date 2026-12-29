import { AppException } from '../../common/exceptions/app.exception';
import { Money } from '../../common/money/money';
import type { ReportColumn, ReportFilters } from '../report.types';

/** Rows one report will read; beyond this the user narrows the filters. */
export const MAX_REPORT_ROWS = 10_000;

/** Query with `take: TAKE`, then pass the result through here. */
export const TAKE = MAX_REPORT_ROWS + 1;

export function bounded<T>(rows: T[]): T[] {
  if (rows.length > MAX_REPORT_ROWS) {
    throw new AppException(
      'VALIDATION_FAILED',
      `This report has more than ${MAX_REPORT_ROWS} rows. Narrow the filters`,
    );
  }
  return rows;
}

export const day = (value: Date | null) =>
  value === null ? null : value.toISOString().slice(0, 10);

export const money = (value: { toFixed(): string } | null) =>
  value === null ? null : Money.fromDecimal(value).toString();

export function dateRange({ from, to }: ReportFilters) {
  if (!from && !to) return undefined;
  return {
    gte: from ? new Date(`${from}T00:00:00Z`) : undefined,
    lte: to ? new Date(`${to}T00:00:00Z`) : undefined,
  };
}

const column =
  (type: ReportColumn['type']) =>
  (key: string, label: string, paymentData?: boolean): ReportColumn => ({
    key,
    label,
    type,
    ...(paymentData && { paymentData }),
  });

export const text = column('text');
export const date = column('date');
export const amount = column('money');
export const count = column('number');
