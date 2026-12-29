// Turns the list query string into Prisma arguments. Tenancy is added by
// TenantPrisma, never here.
import { Prisma } from '@prisma/client';
import { AppException } from '../common/exceptions/app.exception';
import { parseSort } from '../common/http/pagination';
import { Money } from '../common/money/money';
import type { DisplayStatus } from './display-status';
import type { ListInvoicesDto } from './dto/list-invoices.dto';

/** Must select exactly the rows `invoiceDisplayStatus()` labels `status`. */
export function displayStatusWhere(
  status: DisplayStatus,
): Prisma.InvoiceWhereInput {
  const extracted = { processingStatus: 'SUCCEEDED' } as const;
  switch (status) {
    case 'FAILED':
      return { processingStatus: 'FAILED' };
    case 'UPLOADED':
      return { processingStatus: { in: ['UPLOADED', 'QUEUED'] } };
    case 'PROCESSING':
      return { processingStatus: 'PROCESSING' };
    case 'REJECTED':
      return { ...extracted, approvalStatus: 'REJECTED' };
    case 'APPROVED':
      return { ...extracted, approvalStatus: 'APPROVED' };
    case 'EXTRACTED':
      return {
        ...extracted,
        approvalStatus: 'PENDING',
        reviewStatus: 'NOT_REVIEWED',
      };
    case 'NEEDS_REVIEW':
      return {
        ...extracted,
        approvalStatus: 'PENDING',
        reviewStatus: { not: 'NOT_REVIEWED' },
      };
  }
}

const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

export function invoiceListWhere(
  query: ListInvoicesDto,
): Prisma.InvoiceWhereInput {
  const { from, to, amountMin, amountMax } = query;
  if (from && to && from > to) {
    throw new AppException('VALIDATION_FAILED', 'from must not be after to');
  }
  if (
    amountMin &&
    amountMax &&
    Money.parse(amountMin).cmp(Money.parse(amountMax)) > 0
  ) {
    throw new AppException(
      'VALIDATION_FAILED',
      'amountMin must not exceed amountMax',
    );
  }

  const and: Prisma.InvoiceWhereInput[] = [];
  if (query.displayStatus) {
    and.push(displayStatusWhere(query.displayStatus));
  }
  const q = query.q?.trim();
  if (q) {
    const contains = { contains: q, mode: 'insensitive' } as const;
    and.push({
      OR: [
        { invoiceNumber: contains },
        { vendor: { name: contains } },
        { document: { fileName: contains } },
      ],
    });
  }

  return {
    deletedAt: null,
    processingStatus: query.processingStatus,
    reviewStatus: query.reviewStatus,
    approvalStatus: query.approvalStatus,
    paymentStatus: query.paymentStatus,
    vendorId: query.vendorId,
    invoiceDate:
      from || to
        ? {
            gte: from ? toDate(from) : undefined,
            lte: to ? toDate(to) : undefined,
          }
        : undefined,
    totalAmount:
      amountMin || amountMax ? { gte: amountMin, lte: amountMax } : undefined,
    AND: and,
  };
}

const SORT_FIELDS = [
  'createdAt',
  'invoiceDate',
  'dueDate',
  'totalAmount',
  'invoiceNumber',
  'vendorName',
] as const;

export function invoiceListOrder(
  sort: string | undefined,
): Prisma.InvoiceOrderByWithRelationInput[] {
  const { field, direction } = parseSort(sort, SORT_FIELDS, {
    field: 'createdAt',
    direction: 'desc',
  });
  const nullsLast = { sort: direction, nulls: 'last' } as const;
  const primary: Prisma.InvoiceOrderByWithRelationInput =
    field === 'vendorName'
      ? { vendor: { name: direction } }
      : field === 'createdAt'
        ? { createdAt: direction }
        : { [field]: nullsLast };
  // The id breaks ties so pages never overlap.
  return [primary, { id: 'asc' }];
}
