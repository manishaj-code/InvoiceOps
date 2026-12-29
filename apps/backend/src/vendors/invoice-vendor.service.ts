// A person links an invoice to a vendor record. The values read from the
// document are not changed, only which record they belong to.
import { Injectable, Logger } from '@nestjs/common';
import { Prisma, Vendor } from '@prisma/client';
import { matchParty } from '../extraction/persistence/party-match';
import { vendorCandidates } from '../extraction/persistence/party-queries';
import {
  createVendorRecord,
  vendorDraft,
} from '../extraction/persistence/vendor-from-fields';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { InvoiceChecksService } from '../invoices/corrections/invoice-checks.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { vendorNotFound } from './vendor.views';

@Injectable()
export class InvoiceVendorService {
  private readonly logger = new Logger(InvoiceVendorService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly checks: InvoiceChecksService,
    private readonly audit: AuditService,
  ) {}

  /** Adds the vendor printed on the invoice as a record and links the invoice to it. */
  async createFromInvoice(
    user: AuthUser,
    invoiceId: string,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
    });
    if (!invoice) throw new AppException('NOT_FOUND', 'Invoice not found');
    const fields = await db.invoiceField.findMany({
      where: { invoiceId, fieldKey: { startsWith: 'vendor.' } },
      select: { fieldKey: true, currentValue: true },
    });
    const values = new Map(fields.map((f) => [f.fieldKey, f.currentValue]));
    const draft = vendorDraft((key) => values.get(key), invoice.currency);
    if (!draft) {
      throw new AppException(
        'VALIDATION_FAILED',
        'This invoice has no vendor name to create a vendor from',
      );
    }
    const matches = matchParty(
      await vendorCandidates(db),
      draft.name,
      draft.gstin,
    );
    // Never a second record for a vendor that is already stored.
    if (matches.linkedId) {
      return this.link(user, invoiceId, matches.linkedId, context);
    }
    let created: Vendor;
    try {
      created = await db.$transaction(async (tx) => {
        const row = await createVendorRecord(tx, organizationId, draft);
        await this.audit.log(
          {
            organizationId,
            actorId: userId,
            action: 'vendor.create',
            entityType: 'Vendor',
            entityId: row.id,
            after: {
              name: row.name,
              gstin: row.gstin,
              createdFromInvoice: invoiceId,
            },
            correlationId: context.requestId,
            ip: context.ip,
          },
          tx,
        );
        return row;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new AppException('CONFLICT', 'A vendor with this GSTIN exists');
      }
      throw error;
    }
    return this.link(user, invoiceId, created.id, context);
  }

  async link(
    user: AuthUser,
    invoiceId: string,
    vendorId: string,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
    });
    if (!invoice) throw new AppException('NOT_FOUND', 'Invoice not found');
    if (invoice.approvalStatus === 'APPROVED') {
      throw new AppException(
        'INVOICE_LOCKED',
        'An approved invoice cannot be changed',
      );
    }
    if (invoice.processingStatus !== 'SUCCEEDED') {
      throw new AppException(
        'INVALID_STATE_TRANSITION',
        'Only a processed invoice can be linked to a vendor',
      );
    }
    const vendor = await db.vendor.findFirst({
      where: { id: vendorId, deletedAt: null },
    });
    if (!vendor) throw vendorNotFound();
    if (!vendor.isActive || vendor.mergedIntoId) {
      throw new AppException('CONFLICT', 'This vendor is not active');
    }
    const result = { invoiceId, vendorId };
    if (invoice.vendorId === vendorId) {
      return { ...result, checksRefreshed: true };
    }

    await db.$transaction(async (tx) => {
      const moved = await tx.invoice.updateMany({
        where: {
          id: invoiceId,
          version: invoice.version,
          approvalStatus: { not: 'APPROVED' },
        },
        data: {
          vendorId,
          version: { increment: 1 },
          ...(invoice.reviewStatus === 'REVIEWED' && {
            reviewStatus: 'NEEDS_REVIEW',
          }),
        },
      });
      if (moved.count === 0) {
        throw new AppException(
          'CONFLICT',
          'The invoice changed while it was being linked. Try again',
        );
      }
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'invoice.vendor_linked',
          entityType: 'Invoice',
          entityId: invoiceId,
          before: { vendorId: invoice.vendorId },
          after: { vendorId, vendorName: vendor.name },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    });

    let checksRefreshed = true;
    try {
      await this.checks.run(organizationId, invoiceId, {
        actorId: userId,
        correlationId: context.requestId,
        ip: context.ip,
      });
    } catch (error) {
      checksRefreshed = false;
      this.logger.error(
        `Checks after linking invoice ${invoiceId} failed [${context.requestId}]`,
        error instanceof Error ? error.stack : String(error),
      );
    }
    return { ...result, checksRefreshed };
  }
}
