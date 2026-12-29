// Read-only invoice figures over one organization's records. Amounts are kept per currency and
// are never converted or added across currencies. Nothing here writes.
import { Injectable } from '@nestjs/common';
import { ApprovalStatus, Prisma } from '@prisma/client';
import { Money } from '../../common/money/money';
import { CurrencyTotals, money, topVendors } from '../../dashboard/aggregate';
import { UNPAID } from '../../dashboard/invoice-groups';
import { settledInvoices } from '../../reports/definitions/settlement-reports';
import { day } from '../../reports/definitions/shared';
import { OrgClient, TenantPrisma } from '../../prisma/tenant-prisma';
import type { KpiFigure, KpiRecord } from './kpi.types';
import {
  approvalLabel,
  expenseWhere,
  figure,
  invoiceScope,
  KpiFilter,
  Listed,
  LISTED_RECORDS,
  listed,
  range,
} from './kpi-filter';

/** Five vendors and one row for the rest, per currency. */
const VENDOR_ROWS = 6;

export interface ExpenseGroup {
  currency: string;
  approvalStatus: ApprovalStatus;
  invoiceDate: Date | null;
  vendorId: string | null;
  count: number;
  amount: Money;
}

const RECORD_SELECT = {
  id: true,
  invoiceNumber: true,
  invoiceDate: true,
  currency: true,
  totalAmount: true,
  vendor: { select: { name: true } },
} satisfies Prisma.InvoiceSelect;

type RecordRow = Prisma.InvoiceGetPayload<{ select: typeof RECORD_SELECT }>;

const invoiceRecord = (row: RecordRow): KpiRecord => ({
  kind: 'invoice',
  id: row.id,
  invoiceId: row.id,
  statementId: null,
  title: row.invoiceNumber ?? 'Unnumbered invoice',
  subtitle: row.vendor?.name ?? 'No vendor',
  date: day(row.invoiceDate),
  dateLabel: 'dated',
  currency: row.currency,
  amount: row.totalAmount ? money(row.totalAmount).toString() : null,
});

@Injectable()
export class KpiService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** Approved invoices that still have a balance; `overdueOnly` keeps those past due. */
  async payable(
    organizationId: string,
    filter: KpiFilter,
    overdueOnly: boolean,
  ): Promise<{ figures: KpiFigure[] } & Listed> {
    const due = range(filter.window);
    const where: Prisma.InvoiceWhereInput = {
      approvalStatus: ApprovalStatus.APPROVED,
      currency: filter.currency,
      ...(filter.invoiceIds && { id: { in: filter.invoiceIds } }),
      ...((due || overdueOnly) && {
        dueDate: {
          ...due,
          ...(overdueOnly && {
            lt: new Date(`${day(filter.today)}T00:00:00Z`),
          }),
        },
      }),
    };
    const settled = await settledInvoices(
      this.tenant.forOrg(organizationId),
      { vendorId: filter.vendorId },
      { ...where, paymentStatus: { in: UNPAID } },
    );
    const open = settled.flatMap(({ row, outstanding }) =>
      outstanding && outstanding.cmp(Money.zero()) > 0
        ? [{ row, outstanding }]
        : [],
    );

    const totals = new CurrencyTotals();
    const counts = new Map<string, number>();
    for (const { row, outstanding } of open) {
      if (!row.currency) continue;
      totals.add(row.currency, outstanding);
      counts.set(row.currency, (counts.get(row.currency) ?? 0) + 1);
    }
    // Nothing owed is a real zero for every currency that has approved invoices.
    const currencies =
      open.length > 0
        ? totals.currencies()
        : await this.approvedCurrencies(organizationId, filter, where);
    const label = overdueOnly ? 'Overdue' : 'Outstanding';
    const figures = currencies.map((currency) =>
      figure(
        label,
        currency,
        totals.get(currency).toString(),
        counts.get(currency) ?? 0,
      ),
    );
    return {
      figures,
      ...listed(open, ({ row, outstanding }) => ({
        ...invoiceRecord(row),
        date: day(row.dueDate),
        dateLabel: 'due',
        amount: outstanding.toString(),
      })),
    };
  }

  /** Approved (recorded) invoice value by vendor, largest first in each currency. */
  async topVendors(
    organizationId: string,
    filter: KpiFilter,
  ): Promise<{ figures: KpiFigure[] } & Listed> {
    const db = this.tenant.forOrg(organizationId);
    const where: Prisma.InvoiceWhereInput = {
      ...invoiceScope(filter),
      invoiceDate: range(filter.window),
      approvalStatus: ApprovalStatus.APPROVED,
      totalAmount: { not: null },
      currency: filter.currency ?? { not: null },
    };
    const groups = await db.invoice.groupBy({
      by: ['vendorId', 'currency'],
      where,
      _count: { _all: true },
      _sum: { totalAmount: true },
    });
    const names = await this.vendorNames(
      db,
      groups.flatMap((group) => group.vendorId ?? []),
    );
    const figures = topVendors(
      groups.map((group) => ({
        vendorId: group.vendorId,
        name: (group.vendorId && names.get(group.vendorId)) || 'No vendor',
        currency: group.currency!,
        amount: money(group._sum.totalAmount).toString(),
        count: group._count._all,
      })),
      VENDOR_ROWS,
    ).map((row) => figure(row.name, row.currency, row.amount, row.count));
    return { figures, ...(await this.records(db, where)) };
  }

  /**
   * Expense totals grouped for the caller, the invoices behind them, and how many matching
   * invoices have no total or currency and so are in none of the groups.
   */
  async expenses(
    organizationId: string,
    filter: KpiFilter,
  ): Promise<{ groups: ExpenseGroup[]; withoutTotal: number } & Listed> {
    const db = this.tenant.forOrg(organizationId);
    const where = expenseWhere(filter);
    const complete: Prisma.InvoiceWhereInput = {
      ...where,
      totalAmount: { not: null },
      currency: filter.currency ?? { not: null },
    };
    const [groups, withoutTotal, records] = await Promise.all([
      db.invoice.groupBy({
        by: ['currency', 'approvalStatus', 'invoiceDate', 'vendorId'],
        where: complete,
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      db.invoice.count({
        where: {
          AND: [where, { OR: [{ totalAmount: null }, { currency: null }] }],
        },
      }),
      this.records(db, complete),
    ]);
    return {
      groups: groups.map((group) => ({
        currency: group.currency!,
        approvalStatus: group.approvalStatus,
        invoiceDate: group.invoiceDate,
        vendorId: group.vendorId,
        count: group._count._all,
        amount: money(group._sum.totalAmount),
      })),
      withoutTotal,
      ...records,
    };
  }

  /** Expense totals by vendor, largest first per currency, approved apart. */
  async expensesByVendor(
    organizationId: string,
    groups: ExpenseGroup[],
  ): Promise<KpiFigure[]> {
    const names = await this.vendorNames(
      this.tenant.forOrg(organizationId),
      groups.flatMap((group) => group.vendorId ?? []),
    );
    return (
      [ApprovalStatus.APPROVED, ApprovalStatus.PENDING] as ApprovalStatus[]
    ).flatMap((status) => {
      const byVendor = new Map<
        string,
        { name: string; currency: string; amount: Money; count: number }
      >();
      for (const group of groups) {
        if (group.approvalStatus !== status) continue;
        const key = `${group.vendorId ?? ''}|${group.currency}`;
        const row = byVendor.get(key) ?? {
          name: (group.vendorId && names.get(group.vendorId)) || 'No vendor',
          currency: group.currency,
          amount: Money.zero(),
          count: 0,
        };
        row.amount = row.amount.add(group.amount);
        row.count += group.count;
        byVendor.set(key, row);
      }
      return topVendors(
        [...byVendor].map(([key, row]) => ({
          ...row,
          vendorId: key,
          amount: row.amount.toString(),
        })),
        VENDOR_ROWS,
      ).map((row) =>
        figure(
          `${row.name}, ${approvalLabel(status)}`,
          row.currency,
          row.amount,
          row.count,
        ),
      );
    });
  }

  private async records(
    db: OrgClient,
    where: Prisma.InvoiceWhereInput,
  ): Promise<Listed> {
    const [rows, total] = await Promise.all([
      db.invoice.findMany({
        where,
        orderBy: [{ invoiceDate: 'desc' }, { id: 'asc' }],
        take: LISTED_RECORDS,
        select: RECORD_SELECT,
      }),
      db.invoice.count({ where }),
    ]);
    return listed(rows, invoiceRecord, total);
  }

  private async approvedCurrencies(
    organizationId: string,
    filter: KpiFilter,
    where: Prisma.InvoiceWhereInput,
  ): Promise<string[]> {
    const groups = await this.tenant.forOrg(organizationId).invoice.groupBy({
      by: ['currency'],
      where: {
        ...where,
        deletedAt: null,
        vendorId: filter.vendorId,
        currency: filter.currency ?? { not: null },
      },
    });
    return groups.map((group) => group.currency!).sort();
  }

  private async vendorNames(db: OrgClient, ids: string[]) {
    const vendors = await db.vendor.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(vendors.map((vendor) => [vendor.id, vendor.name]));
  }
}
