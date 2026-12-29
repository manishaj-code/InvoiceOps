// A person's decisions on suggestions: confirm (also manual, partial and split),
// reject and reverse. Locks: the bank transaction first, then the payment.
import { Injectable } from '@nestjs/common';
import { MatchClass } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import { paymentNotFound } from '../payments/allocation.service';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import type { ConfirmMatchDto } from './dto/reconciliation.dto';
import {
  absoluteAmount,
  isOutgoing,
  MATCH_PAYMENT_INCLUDE,
  refreshTxnStates,
  sumMatched,
  toMatchPayment,
} from './match-store';
import {
  logDecision,
  manualMatch,
  matchTolerance,
  requireInStatement,
} from './match-helpers';
import {
  statementNotFound,
  transactionNotFound,
} from './reconciliation.errors';

export interface ConfirmInput extends ConfirmMatchDto {
  idempotencyKey?: string;
}

@Injectable()
export class MatchDecisionService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    private readonly locks: RowLocks,
    private readonly audit: AuditService,
  ) {}

  /** Returns the match id; a repeated key returns the first confirmation's. */
  async confirm(
    user: AuthUser,
    statementId: string,
    input: ConfirmInput,
    context: RequestContext,
  ): Promise<string> {
    const tolerance = await matchTolerance(this.prisma, user.organizationId);
    return this.tenant.forOrg(user.organizationId).$transaction(async (tx) => {
      await this.locks.bankTransactions(tx, user.organizationId, [
        input.bankTransactionId,
      ]);
      await requireInStatement(tx, statementId, input.bankTransactionId);
      return this.confirmWithin(tx, user, input, tolerance, context);
    }, MONEY_TRANSACTION);
  }

  /** The caller holds the lock on the bank transaction. */
  async confirmWithin(
    tx: OrgTransaction,
    user: AuthUser,
    input: ConfirmInput,
    toleranceDays: number,
    context: RequestContext,
  ): Promise<string> {
    const { organizationId, userId } = user;
    const { bankTransactionId, paymentId, idempotencyKey } = input;
    await this.locks.payment(tx, organizationId, paymentId);
    if (idempotencyKey) {
      const earlier = await this.replayed(tx, idempotencyKey, input);
      if (earlier) return earlier;
    }
    const txn = await tx.bankTransaction.findFirst({
      where: { id: bankTransactionId },
      include: { matches: true },
    });
    if (!txn) throw transactionNotFound();
    if (!isOutgoing(txn)) {
      throw new AppException(
        'VALIDATION_FAILED',
        'Money received cannot be matched to a vendor payment',
      );
    }
    const payment = await tx.payment.findFirst({
      where: { id: paymentId },
      include: MATCH_PAYMENT_INCLUDE,
    });
    if (!payment) throw paymentNotFound();
    if (payment.status === 'VOID') {
      throw new AppException('CONFLICT', 'A voided payment cannot be matched');
    }
    if (payment.currency !== txn.currency) {
      throw new AppException(
        'CURRENCY_MISMATCH',
        `The bank row is in ${txn.currency}, the payment in ${payment.currency}`,
      );
    }
    const pair = txn.matches.filter((m) => m.paymentId === paymentId);
    if (pair.some((m) => m.status === 'CONFIRMED')) {
      throw new AppException(
        'CONFLICT',
        'This payment is already matched to this bank row',
      );
    }

    const txnRemaining = absoluteAmount(txn).sub(
      sumMatched(txn.matches.filter((m) => m.status === 'CONFIRMED')),
    );
    const candidate = toMatchPayment(payment);
    const amount = input.amount
      ? Money.parse(input.amount)
      : txnRemaining.cmp(candidate.remaining) < 0
        ? txnRemaining
        : candidate.remaining;
    if (input.amount && amount.cmp(Money.zero()) <= 0) {
      throw new AppException(
        'VALIDATION_FAILED',
        'An amount must be above zero',
      );
    }
    if (
      amount.cmp(Money.zero()) <= 0 ||
      amount.cmp(txnRemaining) > 0 ||
      amount.cmp(candidate.remaining) > 0
    ) {
      throw new AppException(
        'MATCH_EXCEEDS_AMOUNT',
        `Unmatched: ${txnRemaining.toString()} on the bank row, ${candidate.remaining.toString()} on the payment`,
      );
    }

    const decided = {
      status: 'CONFIRMED' as const,
      matchedAmount: amount.toString(),
      notes: input.notes || null,
      decidedById: userId,
      decidedAt: new Date(),
    };
    const suggestion = pair.find((m) => m.status === 'SUGGESTED');
    let matchId = suggestion?.id;
    if (matchId) {
      await tx.reconciliationMatch.updateMany({
        where: { id: matchId },
        data: decided,
      });
    } else {
      const scored = manualMatch(txn, candidate, txnRemaining, toleranceDays);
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
    // Nothing else can apply to a fully matched bank row.
    if (amount.eq(txnRemaining)) {
      await tx.reconciliationMatch.deleteMany({
        where: { bankTransactionId, status: 'SUGGESTED' },
      });
    }
    await refreshTxnStates(tx, [bankTransactionId]);
    await logDecision(
      this.audit,
      tx,
      user,
      context,
      'match.confirmed',
      matchId,
      {
        bankTransactionId,
        paymentId,
        amount: amount.toString(),
        idempotencyKey,
      },
    );
    return matchId;
  }

  /**
   * Confirms every EXACT suggestion; each one is its own audited confirmation. `only` limits
   * it to the suggestions a person was shown and keys each confirmation, so a repeat is a no-op.
   */
  async confirmExact(
    user: AuthUser,
    statementId: string,
    context: RequestContext,
    only?: { matchIds: string[]; key: string },
  ) {
    const db = this.tenant.forOrg(user.organizationId);
    const statement = await db.bankStatement.findFirst({
      where: { id: statementId },
    });
    if (!statement) throw statementNotFound();
    const rows = await db.reconciliationMatch.findMany({
      where: {
        status: 'SUGGESTED',
        matchClass: MatchClass.EXACT_MATCH,
        bankTransaction: { statementId },
        ...(only && { id: { in: only.matchIds } }),
      },
      orderBy: [{ score: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });

    const confirmed: { bankTransactionId: string; matchId: string }[] = [];
    const skipped: { bankTransactionId: string; reason: string }[] = [];
    const done = new Set<string>();
    for (const row of rows) {
      const { bankTransactionId, paymentId } = row;
      if (!paymentId || done.has(bankTransactionId)) continue;
      done.add(bankTransactionId);
      try {
        const matchId = await this.confirm(
          user,
          statementId,
          // The suggested amount, not whatever is left: if a balance has moved
          // since the run, the row is skipped instead of matched in part.
          {
            bankTransactionId,
            paymentId,
            amount: row.matchedAmount?.toString(),
            ...(only && {
              idempotencyKey: `${only.key}:${bankTransactionId}`,
            }),
          },
          context,
        );
        confirmed.push({ bankTransactionId, matchId });
      } catch (error) {
        if (!(error instanceof AppException)) throw error;
        skipped.push({ bankTransactionId, reason: error.message });
      }
    }
    return { confirmed, skipped };
  }

  tolerance(organizationId: string): Promise<number> {
    return matchTolerance(this.prisma, organizationId);
  }

  /** The audit entry of the first confirmation is the record of its key. */
  private async replayed(
    tx: OrgTransaction,
    key: string,
    input: ConfirmInput,
  ): Promise<string | null> {
    const entry = await tx.auditLog.findFirst({
      where: {
        action: 'match.confirmed',
        after: { path: ['idempotencyKey'], equals: key },
      },
    });
    if (!entry) return null;
    const after = entry.after as Record<string, string>;
    const same =
      after.bankTransactionId === input.bankTransactionId &&
      after.paymentId === input.paymentId &&
      (!input.amount ||
        Money.parse(input.amount).eq(Money.parse(after.amount)));
    if (!same) {
      throw new AppException(
        'CONFLICT',
        'This Idempotency-Key was already used for a different request',
      );
    }
    return entry.entityId;
  }
}
