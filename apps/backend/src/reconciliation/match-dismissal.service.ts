// Undoing a proposal or a decision: reject a suggestion, reverse a confirmed
// match. Neither deletes the record of what was decided.
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { paymentNotFound } from '../payments/allocation.service';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import type { RejectMatchDto } from './dto/reconciliation.dto';
import {
  logDecision,
  manualMatch,
  matchTolerance,
  requireInStatement,
} from './match-helpers';
import {
  absoluteAmount,
  MATCH_PAYMENT_INCLUDE,
  refreshTxnStates,
  toMatchPayment,
} from './match-store';
import { matchNotFound } from './reconciliation.errors';

@Injectable()
export class MatchDismissalService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    private readonly locks: RowLocks,
    private readonly audit: AuditService,
  ) {}

  /** The rejected pair is remembered and not suggested again. */
  async reject(
    user: AuthUser,
    statementId: string,
    dto: RejectMatchDto,
    context: RequestContext,
  ): Promise<string> {
    const { organizationId, userId } = user;
    const tolerance = await matchTolerance(this.prisma, organizationId);
    return this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      const existing = dto.matchId
        ? await tx.reconciliationMatch.findFirst({ where: { id: dto.matchId } })
        : null;
      if (dto.matchId && !existing) throw matchNotFound();
      const bankTransactionId =
        existing?.bankTransactionId ?? dto.bankTransactionId;
      const paymentId = existing?.paymentId ?? dto.paymentId;
      if (!bankTransactionId || !paymentId) {
        throw new AppException(
          'VALIDATION_FAILED',
          'Name a suggestion, or a bank row and a payment',
        );
      }
      await this.locks.bankTransactions(tx, organizationId, [
        bankTransactionId,
      ]);
      await requireInStatement(tx, statementId, bankTransactionId);
      const rows = await tx.reconciliationMatch.findMany({
        where: { bankTransactionId, paymentId },
      });
      if (rows.some((m) => m.status === 'CONFIRMED')) {
        throw new AppException(
          'CONFLICT',
          'Reverse a confirmed match instead of rejecting it',
        );
      }
      if (rows.some((m) => m.status === 'REJECTED')) {
        throw new AppException(
          'CONFLICT',
          'This suggestion is already rejected',
        );
      }
      const decided = {
        status: 'REJECTED' as const,
        matchedAmount: null,
        notes: dto.reason,
        decidedById: userId,
        decidedAt: new Date(),
      };
      let matchId = rows.find((m) => m.status === 'SUGGESTED')?.id;
      if (matchId) {
        await tx.reconciliationMatch.updateMany({
          where: { id: matchId },
          data: decided,
        });
      } else {
        const txn = await tx.bankTransaction.findFirstOrThrow({
          where: { id: bankTransactionId },
        });
        const payment = await tx.payment.findFirst({
          where: { id: paymentId },
          include: MATCH_PAYMENT_INCLUDE,
        });
        if (!payment) throw paymentNotFound();
        const scored = manualMatch(
          txn,
          toMatchPayment(payment),
          absoluteAmount(txn),
          tolerance,
        );
        const created = await tx.reconciliationMatch.create({
          data: {
            organizationId,
            bankTransactionId,
            paymentId,
            ...scored,
            ...decided,
          },
        });
        matchId = created.id;
      }
      await refreshTxnStates(tx, [bankTransactionId]);
      await logDecision(
        this.audit,
        tx,
        user,
        context,
        'match.rejected',
        matchId,
        {
          bankTransactionId,
          paymentId,
          reason: dto.reason,
        },
      );
      return matchId;
    }, MONEY_TRANSACTION);
  }

  /** The row stays, marked reversed, with who and why. */
  async reverse(
    user: AuthUser,
    matchId: string,
    reason: string,
    context: RequestContext,
  ): Promise<void> {
    const { organizationId, userId } = user;
    await this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      const found = await tx.reconciliationMatch.findFirst({
        where: { id: matchId },
      });
      if (!found) throw matchNotFound();
      await this.locks.bankTransactions(tx, organizationId, [
        found.bankTransactionId,
      ]);
      const { count } = await tx.reconciliationMatch.updateMany({
        where: { id: matchId, status: 'CONFIRMED' },
        data: {
          status: 'REVERSED',
          reversedAt: new Date(),
          reversedById: userId,
          reversalReason: reason,
        },
      });
      if (!count) {
        throw new AppException(
          'CONFLICT',
          'Only a confirmed match can be reversed',
        );
      }
      await refreshTxnStates(tx, [found.bankTransactionId]);
      await logDecision(
        this.audit,
        tx,
        user,
        context,
        'match.reversed',
        matchId,
        {
          bankTransactionId: found.bankTransactionId,
          paymentId: found.paymentId,
          reason,
        },
      );
    }, MONEY_TRANSACTION);
  }
}
