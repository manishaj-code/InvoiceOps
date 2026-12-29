import { Injectable } from '@nestjs/common';
import { Prisma, TxnReconState } from '@prisma/client';
import type { AuthUser } from '../common/auth/auth-user';
import { CAPABILITIES, Capability } from '../common/permissions';
import { invoiceDisplayStatus } from '../invoices/display-status';
import { OrgClient, TenantPrisma } from '../prisma/tenant-prisma';
import { money, monthlySeries, topVendors } from './aggregate';
import { invoiceFilter, transactionFilter } from './dashboard.filters';
import type {
  DashboardFilterOptions,
  DashboardSummary,
  DashboardTrends,
  VendorAmount,
} from './dashboard.types';
import type { DashboardQueryDto } from './dto/dashboard-query.dto';
import {
  countWhere,
  loadInvoiceGroups,
  loadOpenAdjustments,
  settlement,
  statusDistribution,
  totalsByCurrency,
} from './invoice-groups';

// `AND` keeps the caller's own filter on the same column in force.
const and = (
  ...where: Prisma.InvoiceWhereInput[]
): Prisma.InvoiceWhereInput => ({ AND: where });

/** Figures come from SQL aggregates (FR-DASH), never from paging through rows. */
@Injectable()
export class DashboardService {
  constructor(private readonly tenant: TenantPrisma) {}

  async summary(
    user: AuthUser,
    query: DashboardQueryDto,
  ): Promise<DashboardSummary> {
    const db = this.tenant.forOrg(user.organizationId);
    const where = invoiceFilter(query);
    const seesPayments = this.sees(user, 'payment.view');
    const [groups, duplicates, adjustments, exceptions] = await Promise.all([
      loadInvoiceGroups(db, where),
      db.duplicateDetection.findMany({
        where: { decision: { not: 'DISMISSED' }, invoice: where },
        distinct: ['invoiceId'],
        select: { invoiceId: true },
      }),
      seesPayments ? loadOpenAdjustments(db, where) : [],
      this.sees(user, 'recon.manage')
        ? db.bankTransaction.count({
            where: {
              ...transactionFilter(query),
              signedAmount: { lt: 0 },
              reconState: { not: TxnReconState.MATCHED },
            },
          })
        : null,
    ]);
    const settled = seesPayments ? settlement(groups, adjustments) : null;

    return {
      totalInvoices: countWhere(groups, () => true),
      totalAmounts: totalsByCurrency(groups).list(),
      pendingReview: countWhere(
        groups,
        (group) => invoiceDisplayStatus(group) === 'NEEDS_REVIEW',
      ),
      approved: countWhere(
        groups,
        (group) => group.approvalStatus === 'APPROVED',
      ),
      duplicates: duplicates.length,
      payments: settled && { paid: settled.paid, unpaid: settled.unpaid },
      reconciliationExceptions: exceptions,
      includesDemoData: countWhere(groups, (group) => group.isDemo) > 0,
    };
  }

  async trends(
    user: AuthUser,
    query: DashboardQueryDto,
  ): Promise<DashboardTrends> {
    const db = this.tenant.forOrg(user.organizationId);
    const where = invoiceFilter(query);
    const seesPayments = this.sees(user, 'payment.view');
    const [groups, dates, vendors, adjustments, reconciliation] =
      await Promise.all([
        loadInvoiceGroups(db, where),
        db.invoice.groupBy({
          by: ['invoiceDate', 'currency'],
          where,
          _count: { _all: true },
          _sum: { totalAmount: true },
        }),
        this.vendorAmounts(db, where),
        seesPayments ? loadOpenAdjustments(db, where) : [],
        this.sees(user, 'recon.manage') ? this.reconciliation(db, query) : null,
      ]);

    let undatedInvoices = 0;
    const dated = dates.flatMap(({ invoiceDate, currency, _count, _sum }) => {
      if (!invoiceDate) {
        undatedInvoices += _count._all;
        return [];
      }
      return [
        {
          invoiceDate,
          currency,
          count: _count._all,
          total: _sum.totalAmount,
        },
      ];
    });

    return {
      monthly: monthlySeries(dated),
      undatedInvoices,
      statusDistribution: statusDistribution(groups),
      vendors,
      payments: seesPayments
        ? settlement(groups, adjustments).byCurrency
        : null,
      reconciliation,
    };
  }

  async filterOptions(user: AuthUser): Promise<DashboardFilterOptions> {
    const vendors = await this.tenant
      .forOrg(user.organizationId)
      .vendor.findMany({
        where: { deletedAt: null, mergedIntoId: null },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      });
    return { vendors };
  }

  private sees(user: AuthUser, capability: Capability): boolean {
    return CAPABILITIES[capability].some((role) => role === user.role);
  }

  private async vendorAmounts(
    db: OrgClient,
    where: Prisma.InvoiceWhereInput,
  ): Promise<VendorAmount[]> {
    const groups = await db.invoice.groupBy({
      by: ['vendorId', 'currency'],
      where: and(where, {
        totalAmount: { not: null },
        currency: { not: null },
      }),
      _count: { _all: true },
      _sum: { totalAmount: true },
    });
    const ids = groups.flatMap((group) => group.vendorId ?? []);
    const vendors = await db.vendor.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const names = new Map(vendors.map((vendor) => [vendor.id, vendor.name]));

    return topVendors(
      groups.map((group) => ({
        vendorId: group.vendorId,
        name: (group.vendorId && names.get(group.vendorId)) || 'No vendor',
        currency: group.currency!,
        amount: money(group._sum.totalAmount).toString(),
        count: group._count._all,
      })),
    );
  }

  private async reconciliation(db: OrgClient, query: DashboardQueryDto) {
    const groups = await db.bankTransaction.groupBy({
      by: ['reconState'],
      where: transactionFilter(query),
      _count: { _all: true },
    });
    return Object.values(TxnReconState).flatMap((state) => {
      const group = groups.find((row) => row.reconState === state);
      return group ? [{ state, count: group._count._all }] : [];
    });
  }
}
