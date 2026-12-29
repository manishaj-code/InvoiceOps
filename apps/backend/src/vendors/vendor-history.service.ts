// One vendor's invoices, payments and per-currency totals.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto, skipTake } from '../common/http/pagination';
import {
  loadInvoiceGroups,
  loadOpenAdjustments,
  settlement,
  totalsByCurrency,
} from '../dashboard/invoice-groups';
import { invoiceSummary, LIST_INCLUDE } from '../invoices/invoice.views';
import { PAYMENT_INCLUDE, paymentSummary } from '../payments/payment.views';
import { OrgClient, TenantPrisma } from '../prisma/tenant-prisma';
import { vendorNotFound, vendorView } from './vendor.views';

@Injectable()
export class VendorHistoryService {
  constructor(private readonly tenant: TenantPrisma) {}

  /**
   * `invoiced` covers every invoice not rejected; `paid` and `outstanding` cover
   * approved ones only, as on the dashboard. Currencies are never added up.
   */
  async detail(organizationId: string, id: string) {
    const db = this.tenant.forOrg(organizationId);
    const vendor = await this.vendor(db, id);
    const where: Prisma.InvoiceWhereInput = {
      vendorId: id,
      deletedAt: null,
      approvalStatus: { not: 'REJECTED' },
    };
    const [groups, adjustments] = await Promise.all([
      loadInvoiceGroups(db, where),
      loadOpenAdjustments(db, where),
    ]);
    const settled = settlement(groups, adjustments).byCurrency;
    return {
      ...vendorView(vendor),
      invoiceCount: groups.reduce((sum, group) => sum + group.count, 0),
      totals: totalsByCurrency(groups)
        .list()
        .map(({ currency, amount }) => {
          const match = settled.find((row) => row.currency === currency);
          return {
            currency,
            invoiced: amount,
            paid: match?.paid ?? '0.00',
            outstanding: match?.outstanding ?? '0.00',
          };
        }),
    };
  }

  async invoices(
    organizationId: string,
    id: string,
    query: PaginationQueryDto,
  ) {
    const db = this.tenant.forOrg(organizationId);
    await this.vendor(db, id);
    const where = { vendorId: id, deletedAt: null };
    const [rows, total] = await Promise.all([
      db.invoice.findMany({
        where,
        include: LIST_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...skipTake(query),
      }),
      db.invoice.count({ where }),
    ]);
    return { items: rows.map(invoiceSummary), total };
  }

  async payments(
    organizationId: string,
    id: string,
    query: PaginationQueryDto,
  ) {
    const db = this.tenant.forOrg(organizationId);
    await this.vendor(db, id);
    const where = { vendorId: id };
    const [rows, total] = await Promise.all([
      db.payment.findMany({
        where,
        include: PAYMENT_INCLUDE,
        orderBy: [{ paymentDate: 'desc' }, { paymentNumber: 'desc' }],
        ...skipTake(query),
      }),
      db.payment.count({ where }),
    ]);
    return { items: rows.map(paymentSummary), total };
  }

  /** Merged vendors stay readable so old links resolve. */
  private async vendor(db: OrgClient, id: string) {
    const row = await db.vendor.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw vendorNotFound();
    return row;
  }
}
