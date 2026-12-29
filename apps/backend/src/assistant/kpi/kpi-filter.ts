// What a figure is narrowed by, and the database conditions that follow from it. Shared by the
// invoice figures and the payment and bank figures so they read the same scope.
import { ApprovalStatus, Prisma } from '@prisma/client';
import type { KpiFigure, KpiRecord } from './kpi.types';
import type { DateWindow } from './period';

export const LISTED_RECORDS = 10;

export interface KpiFilter {
  window: DateWindow;
  vendorId?: string;
  currency?: string;
  /** Set when the question is about the current upload only. */
  invoiceIds?: string[];
  statementId?: string;
  today: Date;
}

/** The first records of a list and how many are not shown. */
export interface Listed {
  records: KpiRecord[];
  moreRecords: number;
}

export const listed = <T>(
  rows: T[],
  toRecord: (row: T) => KpiRecord,
  total: number = rows.length,
): Listed => {
  const records = rows.slice(0, LISTED_RECORDS).map(toRecord);
  return { records, moreRecords: total - records.length };
};

export const range = ({
  from,
  to,
}: DateWindow): Prisma.DateTimeFilter | undefined =>
  from && to
    ? {
        gte: new Date(`${from}T00:00:00.000Z`),
        lte: new Date(`${to}T00:00:00.000Z`),
      }
    : undefined;

export const figure = (
  label: string,
  currency: string | null,
  amount: string | null,
  count: number | null,
  unit: KpiFigure['unit'] = 'invoice',
): KpiFigure => ({ label, currency, amount, count, unit });

/** Invoices of the scope, whatever their state. */
export const invoiceScope = (filter: KpiFilter): Prisma.InvoiceWhereInput => ({
  deletedAt: null,
  vendorId: filter.vendorId,
  currency: filter.currency,
  ...(filter.invoiceIds && { id: { in: filter.invoiceIds } }),
});

/** Expenses (confirmed definition, 14D): by invoice date, not rejected and not void. */
export const expenseWhere = (filter: KpiFilter): Prisma.InvoiceWhereInput => ({
  ...invoiceScope(filter),
  invoiceDate: range(filter.window),
  approvalStatus: { not: ApprovalStatus.REJECTED },
  paymentStatus: { not: 'VOID' },
});

export const approvalLabel = (status: ApprovalStatus): string =>
  status === ApprovalStatus.APPROVED ? 'approved' : 'not yet approved';
