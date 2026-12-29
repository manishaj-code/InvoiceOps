// "Create a payment from this bank row": the payment, its optional allocations
// and the match are saved together or not at all.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import { PaymentService } from '../payments/payment.service';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import type { RecordPaymentDto } from './dto/reconciliation.dto';
import { MatchDecisionService } from './match-decision.service';
import { absoluteAmount, isoDate, isOutgoing, sumMatched } from './match-store';
import { transactionNotFound } from './reconciliation.errors';

@Injectable()
export class TransactionPaymentService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly locks: RowLocks,
    private readonly payments: PaymentService,
    private readonly decisions: MatchDecisionService,
  ) {}

  async record(
    user: AuthUser,
    transactionId: string,
    dto: RecordPaymentDto,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ): Promise<{ paymentId: string; matchId: string }> {
    const { organizationId } = user;
    const tolerance = await this.decisions.tolerance(organizationId);
    return this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      await this.locks.bankTransactions(tx, organizationId, [transactionId]);
      const txn = await tx.bankTransaction.findFirst({
        where: { id: transactionId },
        include: { matches: { where: { status: 'CONFIRMED' } } },
      });
      if (!txn) throw transactionNotFound();

      if (idempotencyKey) {
        const earlier = await tx.payment.findFirst({
          where: { idempotencyKey },
          select: { id: true },
        });
        if (earlier) {
          const match = txn.matches.find((m) => m.paymentId === earlier.id);
          if (match) return { paymentId: earlier.id, matchId: match.id };
          throw new AppException(
            'CONFLICT',
            'This Idempotency-Key was already used for a different request',
          );
        }
      }
      if (!isOutgoing(txn)) {
        throw new AppException(
          'VALIDATION_FAILED',
          'Money received cannot be recorded as a vendor payment',
        );
      }
      const remaining = absoluteAmount(txn).sub(sumMatched(txn.matches));
      if (remaining.cmp(Money.zero()) <= 0) {
        throw new AppException(
          'MATCH_EXCEEDS_AMOUNT',
          'The bank row is already fully matched',
        );
      }

      const paymentId = await this.payments.createWithin(
        tx,
        user,
        {
          vendorId: dto.vendorId,
          paymentDate: isoDate(txn.txnDate),
          amount: remaining.toString(),
          currency: txn.currency,
          method: dto.method,
          reference: dto.reference || txn.reference?.slice(0, 100) || undefined,
          bankTxnRef:
            (txn.externalTxnId ?? txn.reference)?.slice(0, 100) || undefined,
          notes: dto.notes,
          allocations: dto.allocations,
          allowOverpayment: dto.allowOverpayment,
          reason: dto.reason,
        },
        idempotencyKey,
        context,
      );
      const matchId = await this.decisions.confirmWithin(
        tx,
        user,
        { bankTransactionId: transactionId, paymentId },
        tolerance,
        context,
      );
      return { paymentId, matchId };
    }, MONEY_TRANSACTION);
  }
}
