// Human-confirmed merge of two vendor records. Invoices and payments move to the
// remaining vendor; the other is kept, marked as merged.
import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { InvoiceChecksService } from '../invoices/corrections/invoice-checks.service';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { vendorNotFound } from './vendor.views';

@Injectable()
export class VendorMergeService {
  private readonly logger = new Logger(VendorMergeService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly locks: RowLocks,
    private readonly checks: InvoiceChecksService,
    private readonly audit: AuditService,
  ) {}

  async merge(
    user: AuthUser,
    sourceId: string,
    intoId: string,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    if (sourceId === intoId) {
      throw new AppException(
        'VALIDATION_FAILED',
        'A vendor cannot be merged into itself',
      );
    }
    const db = this.tenant.forOrg(organizationId);
    const moved = await db.$transaction(async (tx) => {
      await this.locks.vendors(tx, organizationId, [sourceId, intoId]);
      const vendors = await tx.vendor.findMany({
        where: { id: { in: [sourceId, intoId] }, deletedAt: null },
      });
      const source = vendors.find((v) => v.id === sourceId);
      const target = vendors.find((v) => v.id === intoId);
      if (!source || !target) throw vendorNotFound();
      if (source.mergedIntoId || target.mergedIntoId) {
        throw new AppException('CONFLICT', 'The vendor was already merged');
      }
      if (!target.isActive) {
        throw new AppException(
          'CONFLICT',
          'A vendor cannot be merged into a deactivated one',
        );
      }
      const invoices = await tx.invoice.findMany({
        where: { vendorId: sourceId },
        select: {
          id: true,
          processingStatus: true,
          approvalStatus: true,
          deletedAt: true,
        },
      });
      const payments = await tx.payment.findMany({
        where: { vendorId: sourceId },
        select: { id: true },
      });
      await tx.invoice.updateMany({
        where: { vendorId: sourceId },
        data: { vendorId: intoId, version: { increment: 1 } },
      });
      await tx.payment.updateMany({
        where: { vendorId: sourceId },
        data: { vendorId: intoId },
      });
      // Earlier merges into the source now point at the vendor that remains.
      await tx.vendor.updateMany({
        where: { mergedIntoId: sourceId },
        data: { mergedIntoId: intoId },
      });
      await tx.vendor.updateMany({
        where: { id: sourceId },
        data: { mergedIntoId: intoId, isActive: false },
      });
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'vendor.merge',
          entityType: 'Vendor',
          entityId: sourceId,
          before: { name: source.name },
          after: {
            intoId,
            intoName: target.name,
            invoiceIds: invoices.map((i) => i.id),
            paymentIds: payments.map((p) => p.id),
          },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return { invoices, payments: payments.length };
    }, MONEY_TRANSACTION);

    // Under one vendor, open invoices may now be duplicates of each other.
    const open = moved.invoices.filter(
      (i) =>
        !i.deletedAt &&
        i.processingStatus === 'SUCCEEDED' &&
        i.approvalStatus !== 'APPROVED',
    );
    let checksRefreshed = true;
    for (const invoice of open) {
      try {
        await this.checks.run(organizationId, invoice.id, {
          actorId: userId,
          correlationId: context.requestId,
          ip: context.ip,
        });
      } catch (error) {
        checksRefreshed = false;
        this.logger.error(
          `Checks after merging vendor ${sourceId} failed [${context.requestId}]`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return {
      mergedId: sourceId,
      intoId,
      movedInvoices: moved.invoices.length,
      movedPayments: moved.payments,
      checksRefreshed,
    };
  }
}
