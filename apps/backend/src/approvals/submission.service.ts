// Submit for approval (docs/17). The checks are run again first, so the gate
// never judges a result older than the values it gates.
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { InvoiceChecksService } from '../invoices/corrections/invoice-checks.service';
import { InvoiceStateService } from '../invoices/invoice-state.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { assertSubmittable, loadGateSnapshot } from './approval-gate';

const TRANSACTION = { maxWait: 15_000, timeout: 30_000 };

@Injectable()
export class SubmissionService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly state: InvoiceStateService,
    private readonly checks: InvoiceChecksService,
    private readonly audit: AuditService,
  ) {}

  /**
   * `expected` is for a caller that showed the person a particular version first (the
   * assistant): an invoice changed since then is refused, and the key marks the row.
   */
  async submit(
    user: AuthUser,
    invoiceId: string,
    context: RequestContext,
    expected: { version?: number; idempotencyKey?: string } = {},
  ) {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      select: {
        processingStatus: true,
        reviewStatus: true,
        approvalStatus: true,
        version: true,
      },
    });
    if (!invoice) throw new AppException('NOT_FOUND', 'Invoice not found');
    if (invoice.processingStatus !== 'SUCCEEDED') {
      throw new AppException(
        'INVALID_STATE_TRANSITION',
        'The invoice has not been processed successfully',
      );
    }
    if (invoice.approvalStatus === 'APPROVED') {
      throw new AppException(
        'INVALID_STATE_TRANSITION',
        'The invoice is already approved',
      );
    }
    if (
      expected.version !== undefined &&
      expected.version !== invoice.version
    ) {
      throw new AppException(
        'CONFLICT',
        'The invoice changed since it was opened. Reload and try again',
      );
    }
    this.state.assert('review', invoice.reviewStatus, 'REVIEWED');

    await this.checks.run(organizationId, invoiceId, {
      actorId: userId,
      correlationId: context.requestId,
      ip: context.ip,
    });

    await db.$transaction(async (tx) => {
      assertSubmittable(await loadGateSnapshot(tx, invoiceId));
      const moved = await tx.invoice.updateMany({
        where: {
          id: invoiceId,
          version: invoice.version,
          reviewStatus: invoice.reviewStatus,
          approvalStatus: invoice.approvalStatus,
        },
        data: {
          reviewStatus: 'REVIEWED',
          // A rejected invoice returns to the queue when resubmitted.
          approvalStatus: 'PENDING',
          submittedById: userId,
          version: { increment: 1 },
        },
      });
      if (moved.count === 0) {
        throw new AppException(
          'CONFLICT',
          'The invoice changed while it was being submitted. Try again',
        );
      }
      await tx.approval.create({
        data: {
          organizationId,
          invoiceId,
          action: 'SUBMITTED',
          userId,
          idempotencyKey: expected.idempotencyKey,
        },
      });
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'invoice.submitted',
          entityType: 'Invoice',
          entityId: invoiceId,
          before: {
            reviewStatus: invoice.reviewStatus,
            approvalStatus: invoice.approvalStatus,
          },
          after: { reviewStatus: 'REVIEWED', approvalStatus: 'PENDING' },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    }, TRANSACTION);
    return { invoiceId, reviewStatus: 'REVIEWED', approvalStatus: 'PENDING' };
  }
}
