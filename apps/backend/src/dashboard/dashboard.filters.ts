// Turns the dashboard query string into Prisma filters. Tenancy is added by
// TenantPrisma, never here.
import { Prisma } from '@prisma/client';
import { AppException } from '../common/exceptions/app.exception';
import type { DashboardQueryDto } from './dto/dashboard-query.dto';

const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

function dateRange({
  from,
  to,
}: DashboardQueryDto): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  if (from && to && from > to) {
    throw new AppException('VALIDATION_FAILED', 'from must not be after to');
  }
  return {
    gte: from ? toDate(from) : undefined,
    lte: to ? toDate(to) : undefined,
  };
}

export function invoiceFilter(
  query: DashboardQueryDto,
): Prisma.InvoiceWhereInput {
  return {
    deletedAt: null,
    invoiceDate: dateRange(query),
    vendorId: query.vendorId,
    approvalStatus: query.approvalStatus,
    paymentStatus: query.paymentStatus,
  };
}

/** Bank rows have no vendor or invoice status: only the date range applies. */
export function transactionFilter(
  query: DashboardQueryDto,
): Prisma.BankTransactionWhereInput {
  return { txnDate: dateRange(query) };
}
