// `POST /invoices/:id/fields/review`: a person confirms readings that were flagged for review.
// Nothing about the value changes. The field records who confirmed it and when, so rule R001
// stops flagging it; every other rule on the same field is left exactly as it was.
import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { reviewReason } from '../../validation/rules/review';
import { toFieldInput } from '../../validation/validation-input';
import type { ReviewFieldsDto } from './dto/review-fields.dto';
import { InvoiceChecksService } from './invoice-checks.service';
import { staleInvoice } from './stale-invoice';

// Generous because every statement is a round trip to a remote database.
const TRANSACTION = { maxWait: 15_000, timeout: 60_000 };

@Injectable()
export class InvoiceReviewService {
  private readonly logger = new Logger(InvoiceReviewService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
    private readonly checks: InvoiceChecksService,
  ) {}

  async markReviewed(
    user: AuthUser,
    invoiceId: string,
    dto: ReviewFieldsDto,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    const [invoice, organization] = await Promise.all([
      db.invoice.findFirst({
        where: { id: invoiceId, deletedAt: null },
        include: { fields: true },
      }),
      db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    ]);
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
        'Only a processed invoice can be reviewed',
      );
    }
    if (invoice.version !== dto.version) throw staleInvoice();

    const named = dto.fieldKeys ? new Set(dto.fieldKeys) : null;
    const flagged = invoice.fields.filter(
      (field) =>
        (!named || named.has(field.fieldKey)) &&
        reviewReason(toFieldInput(field), organization.confidenceLow) !== null,
    );
    const result = {
      invoiceId,
      reviewedFieldKeys: flagged.map((f) => f.fieldKey),
    };
    if (!flagged.length) return { ...result, checksRefreshed: true };

    await db.$transaction(async (tx) => {
      // Refuses a review made against a version someone else has since replaced.
      const guard = await tx.invoice.updateMany({
        where: {
          id: invoiceId,
          version: dto.version,
          approvalStatus: { not: 'APPROVED' },
          processingStatus: 'SUCCEEDED',
        },
        data: { version: { increment: 1 } },
      });
      if (guard.count === 0) throw staleInvoice();

      await tx.invoiceField.updateMany({
        where: { id: { in: flagged.map((f) => f.id) }, invoiceId },
        data: {
          reviewedById: userId,
          reviewedAt: new Date(),
          reviewRequired: false,
        },
      });
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'invoice.fields_reviewed',
          entityType: 'Invoice',
          entityId: invoiceId,
          before: {
            fields: Object.fromEntries(
              flagged.map((f) => [
                f.fieldKey,
                { reviewRequired: f.reviewRequired },
              ]),
            ),
          },
          after: { fieldKeys: result.reviewedFieldKeys, reviewedBy: userId },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    }, TRANSACTION);

    // The review is saved either way; the caller is told if the checks are stale.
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
        `Checks after reviewing invoice ${invoiceId} failed [${context.requestId}]`,
        error instanceof Error ? error.stack : String(error),
      );
    }
    return { ...result, checksRefreshed };
  }
}
