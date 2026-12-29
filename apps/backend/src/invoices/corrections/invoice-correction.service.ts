// `PATCH /invoices/:id`: a person's corrections. The value read from the
// document is kept; only `currentValue` changes, with who, when and why.
import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { fieldGroup } from '../../extraction/persistence/field-catalogue';
import { matchParty } from '../../extraction/persistence/party-match';
import {
  customerCandidates,
  vendorCandidates,
} from '../../extraction/persistence/party-queries';
import { OrgClient, TenantPrisma } from '../../prisma/tenant-prisma';
import { InvoiceProjectionService } from '../projection/invoice-projection.service';
import { FieldChange, planFields, planLines } from './correction-values';
import type { CorrectInvoiceDto } from './dto/correct-invoice.dto';
import { InvoiceChecksService } from './invoice-checks.service';
import { lineRows, storedLineValues } from './line-rows';
import { staleInvoice } from './stale-invoice';

// Generous because every statement is a round trip to a remote database.
const TRANSACTION = { maxWait: 15_000, timeout: 90_000 };

@Injectable()
export class InvoiceCorrectionService {
  private readonly logger = new Logger(InvoiceCorrectionService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly projection: InvoiceProjectionService,
    private readonly audit: AuditService,
    private readonly checks: InvoiceChecksService,
  ) {}

  async correct(
    user: AuthUser,
    invoiceId: string,
    dto: CorrectInvoiceDto,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      include: { fields: true, lineItems: { orderBy: { lineNo: 'asc' } } },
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
        'Only a processed invoice can be corrected',
      );
    }
    if (invoice.version !== dto.version) throw staleInvoice();

    const fields = planFields(invoice.fields, dto.fields ?? []);
    const storedLines = invoice.lineItems.map(storedLineValues);
    const plan = dto.lineItems && planLines(storedLines, dto.lineItems);
    const lines = plan?.changed ? plan : null;
    const result = {
      invoiceId,
      changedFields: fields.map((field) => field.fieldKey),
      lineItemsChanged: lines !== null,
    };
    if (!fields.length && !lines) return { ...result, checksRefreshed: true };

    const parties = await this.relink(db, invoice.fields, fields);
    const owner = { organizationId, invoiceId };

    await db.$transaction(async (tx) => {
      // Refuses a change made to a version someone else has since replaced.
      const guard = await tx.invoice.updateMany({
        where: {
          id: invoiceId,
          version: dto.version,
          approvalStatus: { not: 'APPROVED' },
          processingStatus: 'SUCCEEDED',
        },
        data: {
          ...parties,
          version: { increment: 1 },
          ...(invoice.reviewStatus === 'REVIEWED' && {
            reviewStatus: 'NEEDS_REVIEW',
          }),
        },
      });
      if (guard.count === 0) throw staleInvoice();

      const correctedAt = new Date();
      for (const change of fields) {
        const data = {
          currentValue: change.newValue,
          source: 'MANUAL' as const,
          correctedById: userId,
          correctedAt,
          reviewRequired: false,
        };
        let fieldId = change.id;
        if (fieldId) {
          await tx.invoiceField.updateMany({ where: { id: fieldId }, data });
        } else {
          ({ id: fieldId } = await tx.invoiceField.create({
            data: {
              ...owner,
              ...data,
              fieldKey: change.fieldKey,
              group: fieldGroup(change.fieldKey),
            },
          }));
        }
        await tx.fieldCorrection.create({
          data: {
            organizationId,
            fieldId,
            previousValue: change.previousValue,
            newValue: change.newValue,
            reason: change.reason,
            userId,
          },
        });
      }

      if (lines) {
        await tx.invoiceLineItem.deleteMany({ where: { invoiceId } });
        const rows = lineRows(lines, invoice.lineItems, owner);
        await tx.invoiceLineItem.createMany({ data: rows });
      }
      await this.projection.project(tx, organizationId, invoiceId);

      const values = (side: 'previousValue' | 'newValue') => ({
        fields: Object.fromEntries(fields.map((f) => [f.fieldKey, f[side]])),
      });
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'invoice.field_corrected',
          entityType: 'Invoice',
          entityId: invoiceId,
          before: {
            ...values('previousValue'),
            ...(lines && { lineItems: storedLines }),
          },
          after: {
            ...values('newValue'),
            reasons: Object.fromEntries(
              fields.flatMap((f) => (f.reason ? [[f.fieldKey, f.reason]] : [])),
            ),
            ...(lines && {
              lineItems: lines.lines.map((l) => ({
                lineNo: l.lineNo,
                id: l.id,
                ...l.values,
              })),
            }),
          },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    }, TRANSACTION);

    // The change is saved either way; the caller is told if the checks are stale.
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
        `Checks after correcting invoice ${invoiceId} failed [${context.requestId}]`,
        error instanceof Error ? error.stack : String(error),
      );
    }
    return { ...result, checksRefreshed };
  }

  /** A corrected vendor or customer identity decides which record is linked. */
  private async relink(
    db: OrgClient,
    stored: { fieldKey: string; currentValue: string | null }[],
    changes: FieldChange[],
  ) {
    const changed = (...keys: string[]) =>
      changes.some((change) => keys.includes(change.fieldKey));
    const value = (key: string) => {
      const change = changes.find((c) => c.fieldKey === key);
      if (change) return change.newValue;
      return stored.find((f) => f.fieldKey === key)?.currentValue ?? null;
    };
    const links: { vendorId?: string | null; customerId?: string | null } = {};
    if (changed('vendor.name', 'vendor.gstin')) {
      links.vendorId = matchParty(
        await vendorCandidates(db),
        value('vendor.name'),
        value('vendor.gstin'),
      ).linkedId;
    }
    if (changed('customer.name', 'customer.gstin')) {
      links.customerId = matchParty(
        await customerCandidates(db),
        value('customer.name'),
        value('customer.gstin'),
      ).linkedId;
    }
    return links;
  }
}
