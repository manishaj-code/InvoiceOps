// One grouped query feeds the KPIs, status chart and settlement figures, so they
// cannot disagree and the page does not pay a database round trip per figure.
import { PaymentStatus, Prisma } from '@prisma/client';
import {
  DISPLAY_STATUSES,
  DisplayStatus,
  invoiceDisplayStatus,
  StatusAxes,
} from '../invoices/display-status';
import type { OrgClient } from '../prisma/tenant-prisma';
import { CurrencyTotals, money } from './aggregate';

export interface InvoiceGroup extends StatusAxes {
  currency: string | null;
  paymentStatus: PaymentStatus;
  isDemo: boolean;
  count: number;
  total: { toFixed(): string } | null;
  allocated: { toFixed(): string } | null;
}

export async function loadInvoiceGroups(
  db: OrgClient,
  where: Prisma.InvoiceWhereInput,
): Promise<InvoiceGroup[]> {
  const groups = await db.invoice.groupBy({
    by: [
      'currency',
      'processingStatus',
      'reviewStatus',
      'approvalStatus',
      'paymentStatus',
      'isDemo',
    ],
    where,
    _count: { _all: true },
    _sum: { totalAmount: true, allocatedAmount: true },
  });
  return groups.map(({ _count, _sum, ...group }) => ({
    ...group,
    count: _count._all,
    total: _sum.totalAmount,
    allocated: _sum.allocatedAmount,
  }));
}

export const countWhere = (
  groups: readonly InvoiceGroup[],
  matches: (group: InvoiceGroup) => boolean,
): number =>
  groups.reduce((sum, group) => sum + (matches(group) ? group.count : 0), 0);

export function totalsByCurrency(
  groups: readonly InvoiceGroup[],
): CurrencyTotals {
  const totals = new CurrencyTotals();
  for (const group of groups) {
    if (group.total) totals.add(group.currency, money(group.total));
  }
  return totals;
}

export function statusDistribution(
  groups: readonly InvoiceGroup[],
): { status: DisplayStatus; count: number }[] {
  return DISPLAY_STATUSES.map((status) => ({
    status,
    count: countWhere(
      groups,
      (group) => invoiceDisplayStatus(group) === status,
    ),
  })).filter((row) => row.count > 0);
}

const PAID: PaymentStatus[] = [PaymentStatus.PAID, PaymentStatus.OVERPAID];
export const UNPAID: PaymentStatus[] = [
  PaymentStatus.UNPAID,
  PaymentStatus.PARTIALLY_PAID,
];

export interface Adjustment {
  amount: { toFixed(): string };
  currency: string | null;
}

/** Adjustments of the approved, still-open invoices that `where` selects. */
export async function loadOpenAdjustments(
  db: OrgClient,
  where: Prisma.InvoiceWhereInput,
): Promise<Adjustment[]> {
  const rows = await db.invoiceAdjustment.findMany({
    where: {
      invoice: {
        AND: [
          where,
          { approvalStatus: 'APPROVED', paymentStatus: { in: UNPAID } },
        ],
      },
    },
    select: { amount: true, invoice: { select: { currency: true } } },
  });
  return rows.map(({ amount, invoice }) => ({
    amount,
    currency: invoice.currency,
  }));
}

/**
 * Paid and outstanding over approved invoices only, since nothing else is
 * payable. Adjustments of still-open invoices reduce what is owed (docs/15).
 */
export function settlement(
  groups: readonly InvoiceGroup[],
  adjustments: readonly Adjustment[],
) {
  const paid = new CurrencyTotals();
  const outstanding = new CurrencyTotals();
  const counts = { paid: 0, unpaid: 0 };
  for (const group of groups) {
    if (group.approvalStatus !== 'APPROVED') continue;
    const allocated = money(group.allocated);
    paid.add(group.currency, allocated);
    if (PAID.includes(group.paymentStatus)) {
      counts.paid += group.count;
    } else if (UNPAID.includes(group.paymentStatus)) {
      counts.unpaid += group.count;
      outstanding.add(group.currency, money(group.total).sub(allocated));
    }
  }
  for (const { amount, currency } of adjustments) {
    outstanding.add(currency, money(null).sub(money(amount)));
  }

  return {
    paid: { count: counts.paid, amounts: paid.list() },
    unpaid: { count: counts.unpaid, amounts: outstanding.list() },
    byCurrency: paid.currencies().map((currency) => ({
      currency,
      paid: paid.get(currency).toString(),
      outstanding: outstanding.get(currency).toString(),
    })),
  };
}
