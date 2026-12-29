// What is owed and what was paid: vendors, outstanding, paid, unpaid, payments.
import { PaymentRecordStatus, PaymentStatus, Prisma } from '@prisma/client';
import { Money } from '../../common/money/money';
import { computePaymentStatus } from '../../payments/payment-status';
import type { OrgClient } from '../../prisma/tenant-prisma';
import type { ReportDefinition, ReportFilters } from '../report.types';
import {
  amount,
  bounded,
  count,
  date,
  dateRange,
  day,
  money,
  TAKE,
  text,
} from './shared';

const INVOICE_INCLUDE = {
  vendor: { select: { name: true } },
  adjustments: { select: { amount: true } },
} satisfies Prisma.InvoiceInclude;

/** Invoices with their settlement computed from allocations and adjustments. */
export async function settledInvoices(
  db: OrgClient,
  filters: ReportFilters,
  where: Prisma.InvoiceWhereInput,
) {
  const rows = await db.invoice.findMany({
    where: {
      ...where,
      deletedAt: null,
      vendorId: filters.vendorId,
      invoiceDate: dateRange(filters),
    },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    take: TAKE,
    include: INVOICE_INCLUDE,
  });
  return bounded(rows).map((row) => {
    const total = row.totalAmount ? Money.fromDecimal(row.totalAmount) : null;
    const allocated = Money.fromDecimal(row.allocatedAmount);
    const adjusted = row.adjustments.reduce(
      (sum, item) => sum.add(Money.fromDecimal(item.amount)),
      Money.zero(),
    );
    const { outstanding } = computePaymentStatus(total, allocated, [adjusted]);
    return { row, total, allocated, adjusted, outstanding };
  });
}

const INVOICE_COLUMNS = [
  text('vendor', 'Vendor'),
  text('invoiceNumber', 'Invoice'),
  date('invoiceDate', 'Invoice date'),
  date('dueDate', 'Due date'),
  text('currency', 'Currency'),
  amount('total', 'Total'),
  amount('allocated', 'Paid'),
  amount('adjusted', 'Adjusted'),
];

function payableReport(
  type: string,
  title: string,
  statuses: PaymentStatus[],
  showOutstanding: boolean,
): ReportDefinition {
  return {
    type,
    title,
    capability: 'payment.view',
    dateLabel: 'Invoice date',
    filters:
      statuses.length > 1
        ? ['from', 'to', 'vendorId', 'paymentStatus']
        : ['from', 'to', 'vendorId'],
    paymentStatuses: statuses,
    columns: showOutstanding
      ? [
          ...INVOICE_COLUMNS,
          amount('outstanding', 'Outstanding'),
          count('daysOverdue', 'Days overdue'),
        ]
      : INVOICE_COLUMNS,
    async load(db, filters) {
      const wanted = filters.paymentStatus as PaymentStatus | undefined;
      const invoices = await settledInvoices(db, filters, {
        approvalStatus: 'APPROVED',
        paymentStatus: wanted ?? { in: statuses },
      });
      const today = Date.parse(day(new Date())!);
      return invoices.map(({ row, ...settled }) => {
        const overdue = row.dueDate
          ? Math.floor((today - row.dueDate.getTime()) / 86_400_000)
          : 0;
        return {
          id: row.id,
          vendor: row.vendor?.name ?? null,
          invoiceNumber: row.invoiceNumber,
          invoiceDate: day(row.invoiceDate),
          dueDate: day(row.dueDate),
          currency: row.currency,
          total: settled.total?.toString() ?? null,
          allocated: settled.allocated.toString(),
          adjusted: settled.adjusted.toString(),
          ...(showOutstanding && {
            outstanding: settled.outstanding?.toString() ?? null,
            daysOverdue: overdue > 0 ? overdue : null,
          }),
        };
      });
    },
  };
}

const vendors: ReportDefinition = {
  type: 'vendors',
  title: 'Vendor summary',
  capability: 'payment.view',
  dateLabel: 'Invoice date',
  filters: ['from', 'to', 'vendorId'],
  columns: [
    text('vendor', 'Vendor'),
    text('currency', 'Currency'),
    count('invoices', 'Invoices'),
    amount('invoiced', 'Invoiced'),
    amount('paid', 'Paid'),
    amount('outstanding', 'Outstanding'),
  ],
  async load(db, filters) {
    // Same definitions as the vendor page: `invoiced` is everything not
    // rejected; `paid` and `outstanding` cover approved invoices only.
    const invoices = await settledInvoices(db, filters, {
      approvalStatus: { not: 'REJECTED' },
      totalAmount: { not: null },
    });
    const groups = new Map<
      string,
      {
        vendorId: string | null;
        vendor: string;
        currency: string | null;
        invoices: number;
        invoiced: Money;
        paid: Money;
        outstanding: Money;
      }
    >();
    for (const { row, total, allocated, outstanding } of invoices) {
      const key = `${row.vendorId ?? ''}|${row.currency ?? ''}`;
      const group = groups.get(key) ?? {
        vendorId: row.vendorId,
        vendor: row.vendor?.name ?? 'No vendor',
        currency: row.currency,
        invoices: 0,
        invoiced: Money.zero(),
        paid: Money.zero(),
        outstanding: Money.zero(),
      };
      group.invoices += 1;
      group.invoiced = group.invoiced.add(total!);
      if (row.approvalStatus === 'APPROVED') {
        group.paid = group.paid.add(allocated);
        if (
          row.paymentStatus === 'UNPAID' ||
          row.paymentStatus === 'PARTIALLY_PAID'
        ) {
          group.outstanding = group.outstanding.add(outstanding!);
        }
      }
      groups.set(key, group);
    }
    return [...groups.values()]
      .sort(
        (a, b) =>
          a.vendor.localeCompare(b.vendor) ||
          (a.currency ?? '').localeCompare(b.currency ?? ''),
      )
      .map((group) => ({
        id: group.vendorId,
        vendor: group.vendor,
        currency: group.currency,
        invoices: group.invoices,
        invoiced: group.invoiced.toString(),
        paid: group.paid.toString(),
        outstanding: group.outstanding.toString(),
      }));
  },
};

const payments: ReportDefinition = {
  type: 'payments',
  title: 'Payment summary',
  capability: 'payment.view',
  dateLabel: 'Payment date',
  filters: ['from', 'to', 'vendorId', 'status'],
  statuses: Object.values(PaymentRecordStatus),
  columns: [
    text('paymentNumber', 'Payment'),
    date('paymentDate', 'Date'),
    text('vendor', 'Vendor'),
    text('currency', 'Currency'),
    amount('amount', 'Amount'),
    amount('allocated', 'Allocated'),
    amount('unallocated', 'Unallocated'),
    text('method', 'Method'),
    text('reference', 'Reference'),
    text('status', 'Status'),
  ],
  async load(db, filters) {
    const rows = await db.payment.findMany({
      where: {
        vendorId: filters.vendorId,
        paymentDate: dateRange(filters),
        // Void payments moved no money; they appear only when asked for.
        status:
          (filters.status as PaymentRecordStatus | undefined) ?? 'RECORDED',
      },
      orderBy: [{ paymentDate: 'desc' }, { paymentNumber: 'desc' }],
      take: TAKE,
      include: {
        vendor: { select: { name: true } },
        allocations: {
          where: { reversedAt: null },
          select: { amount: true },
        },
      },
    });
    return bounded(rows).map((row) => {
      const allocated = row.allocations.reduce(
        (sum, item) => sum.add(Money.fromDecimal(item.amount)),
        Money.zero(),
      );
      return {
        id: row.id,
        paymentNumber: row.paymentNumber,
        paymentDate: day(row.paymentDate),
        vendor: row.vendor?.name ?? null,
        currency: row.currency,
        amount: money(row.amount),
        allocated: allocated.toString(),
        unallocated: Money.fromDecimal(row.amount).sub(allocated).toString(),
        method: row.method,
        reference: row.reference,
        status: row.status,
      };
    });
  },
};

export const SETTLEMENT_REPORTS = [
  vendors,
  payableReport(
    'outstanding',
    'Outstanding invoices',
    [PaymentStatus.UNPAID, PaymentStatus.PARTIALLY_PAID],
    true,
  ),
  payableReport(
    'paid',
    'Paid invoices',
    [PaymentStatus.PAID, PaymentStatus.OVERPAID],
    false,
  ),
  payableReport('unpaid', 'Unpaid invoices', [PaymentStatus.UNPAID], true),
  payments,
];
