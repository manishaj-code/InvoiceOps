// Approve, reject and reopen (docs/17). Each runs in one transaction under a row
// lock, writes its Approval row and audit entry together, and never touches
// `paymentStatus`.
import { Injectable } from '@nestjs/common';
import { ApprovalStatus, ReviewStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuditAction } from '../audit/audit-actions';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { InvoiceStateService } from '../invoices/invoice-state.service';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import { assertApprovable, loadGateSnapshot } from './approval-gate';

export type Decision = 'APPROVED' | 'REJECTED' | 'REOPENED';

export interface DecisionRequest {
  comment?: string;
  version?: number;
  idempotencyKey?: string;
}

const AUDIT_ACTIONS: Record<Decision, AuditAction> = {
  APPROVED: 'invoice.approved',
  REJECTED: 'invoice.rejected',
  REOPENED: 'invoice.reopened',
};

interface Subject {
  processingStatus: string;
  reviewStatus: ReviewStatus;
  approvalStatus: ApprovalStatus;
  submittedById: string | null;
  version: number;
}

interface Target {
  reviewStatus: ReviewStatus;
  approvalStatus: ApprovalStatus;
}

@Injectable()
export class DecisionService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly locks: RowLocks,
    private readonly state: InvoiceStateService,
    private readonly audit: AuditService,
  ) {}

  /** A repeat of the decision already in force returns it unchanged. */
  async decide(
    user: AuthUser,
    invoiceId: string,
    action: Decision,
    request: DecisionRequest,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    return db.$transaction(async (tx) => {
      // Serializes two deciders, and reopen against a payment allocation.
      await this.locks.invoices(tx, organizationId, [invoiceId]);
      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, deletedAt: null },
        select: {
          processingStatus: true,
          reviewStatus: true,
          approvalStatus: true,
          submittedById: true,
          version: true,
        },
      });
      if (!invoice) throw new AppException('NOT_FOUND', 'Invoice not found');

      const earlier = await this.replayed(tx, user, invoiceId, action, request);
      if (earlier) return this.result(tx, invoiceId, earlier.id);

      if (
        request.version !== undefined &&
        request.version !== invoice.version
      ) {
        throw new AppException(
          'CONFLICT',
          'The invoice changed since it was opened. Reload and try again',
        );
      }
      const { target, override } = await this.check(tx, user, invoiceId, {
        action,
        invoice,
      });

      const moved = await tx.invoice.updateMany({
        where: {
          id: invoiceId,
          approvalStatus: invoice.approvalStatus,
          version: invoice.version,
        },
        data: { ...target, version: { increment: 1 } },
      });
      if (moved.count === 0) {
        throw new AppException(
          'CONFLICT',
          'The invoice changed while the decision was saved. Try again',
        );
      }
      const approval = await tx.approval.create({
        data: {
          organizationId,
          invoiceId,
          action,
          userId,
          comment: request.comment || null,
          idempotencyKey: request.idempotencyKey,
        },
      });
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: AUDIT_ACTIONS[action],
          entityType: 'Invoice',
          entityId: invoiceId,
          before: {
            reviewStatus: invoice.reviewStatus,
            approvalStatus: invoice.approvalStatus,
          },
          after: {
            ...target,
            comment: request.comment || null,
            ...(override && { segregationOverride: true }),
          },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return this.result(tx, invoiceId, approval.id);
    }, MONEY_TRANSACTION);
  }

  /** Throws unless the move is allowed; says where it leads. */
  private async check(
    tx: OrgTransaction,
    user: AuthUser,
    invoiceId: string,
    { action, invoice }: { action: Decision; invoice: Subject },
  ): Promise<{ target: Target; override: boolean }> {
    if (action === 'REOPENED') {
      if (invoice.approvalStatus !== 'APPROVED') {
        throw new AppException(
          'INVALID_STATE_TRANSITION',
          'Only an approved invoice can be reopened',
        );
      }
      const active = await tx.paymentAllocation.count({
        where: { invoiceId, reversedAt: null },
      });
      if (active) {
        throw new AppException(
          'CONFLICT',
          'Reverse the payment allocations before reopening the invoice',
        );
      }
      return {
        target: { approvalStatus: 'PENDING', reviewStatus: 'NEEDS_REVIEW' },
        override: false,
      };
    }

    this.state.assert('approval', invoice.approvalStatus, action);
    if (action === 'REJECTED') {
      if (invoice.reviewStatus !== 'REVIEWED') {
        throw new AppException(
          'INVALID_STATE_TRANSITION',
          'The invoice has not been submitted for approval',
        );
      }
      // Back to the accountant, who corrects and submits it again.
      return {
        target: { approvalStatus: 'REJECTED', reviewStatus: 'NEEDS_REVIEW' },
        override: false,
      };
    }

    assertApprovable(await loadGateSnapshot(tx, invoiceId));
    return {
      target: { approvalStatus: 'APPROVED', reviewStatus: 'REVIEWED' },
      override: await this.segregation(tx, user, invoice.submittedById),
    };
  }

  /** True when an administrator approves their own submission. */
  private async segregation(
    tx: OrgTransaction,
    user: AuthUser,
    submittedById: string | null,
  ): Promise<boolean> {
    if (submittedById !== user.userId) return false;
    const organization = await tx.organization.findUniqueOrThrow({
      where: { id: user.organizationId },
      select: { requireSegregation: true },
    });
    if (!organization.requireSegregation) return false;
    if (user.role === 'ADMIN') return true;
    throw new AppException(
      'SEGREGATION_OF_DUTIES',
      'You submitted this invoice, so someone else must approve it',
    );
  }

  /** The stored decision this request repeats, or null when it is new. */
  private async replayed(
    tx: OrgTransaction,
    user: AuthUser,
    invoiceId: string,
    action: Decision,
    { idempotencyKey }: DecisionRequest,
  ) {
    if (idempotencyKey) {
      const keyed = await tx.approval.findFirst({
        where: { invoiceId, idempotencyKey },
      });
      if (keyed) {
        if (keyed.action !== action || keyed.userId !== user.userId) {
          throw new AppException(
            'CONFLICT',
            'This Idempotency-Key was already used for a different request',
          );
        }
        return keyed;
      }
    }
    if (action === 'REOPENED') return null;
    const inForce = await tx.invoice.count({
      where: { id: invoiceId, approvalStatus: action },
    });
    if (!inForce) return null;
    return tx.approval.findFirst({
      where: { invoiceId, action },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async result(
    tx: OrgTransaction,
    invoiceId: string,
    approvalId: string,
  ) {
    const invoice = await tx.invoice.findFirstOrThrow({
      where: { id: invoiceId },
      select: { reviewStatus: true, approvalStatus: true, version: true },
    });
    const approval = await tx.approval.findFirstOrThrow({
      where: { id: approvalId },
    });
    const member = await tx.organizationMember.findFirst({
      where: { userId: approval.userId },
      select: { user: { select: { name: true } } },
    });
    return {
      invoiceId,
      ...invoice,
      decision: {
        id: approval.id,
        action: approval.action,
        userId: approval.userId,
        userName: member?.user.name ?? null,
        comment: approval.comment,
        createdAt: approval.createdAt.toISOString(),
      },
    };
  }
}
