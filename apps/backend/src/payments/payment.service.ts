// Recording and voiding outgoing payments (docs/15).
import { Injectable } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import { assertMayReverse, assertPositive } from './allocation-rules';
import { AllocationService, paymentNotFound } from './allocation.service';
import type { CreatePaymentDto } from './dto/payment.dto';
import { MONEY_TRANSACTION, RowLocks } from './row-locks.service';

@Injectable()
export class PaymentService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly locks: RowLocks,
    private readonly allocations: AllocationService,
    private readonly audit: AuditService,
  ) {}

  /** Returns the payment id; a repeated key returns the first payment's. */
  async create(
    user: AuthUser,
    dto: CreatePaymentDto,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ): Promise<string> {
    const db = this.tenant.forOrg(user.organizationId);
    return db.$transaction(
      (tx) => this.createWithin(tx, user, dto, idempotencyKey, context),
      MONEY_TRANSACTION,
    );
  }

  /** `create` as one step of a larger transaction. */
  async createWithin(
    tx: OrgTransaction,
    user: AuthUser,
    dto: CreatePaymentDto,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ): Promise<string> {
    const { organizationId, userId } = user;
    const amount = Money.parse(dto.amount);
    assertPositive(amount);
    const paymentNumber = await this.locks.nextPaymentNumber(
      tx,
      organizationId,
    );
    if (idempotencyKey) {
      const earlier = await this.replayed(tx, idempotencyKey, dto);
      if (earlier) return earlier;
    }
    const vendor = await tx.vendor.findFirst({
      where: { id: dto.vendorId, deletedAt: null },
      select: { mergedIntoId: true },
    });
    if (!vendor) throw new AppException('NOT_FOUND', 'Vendor not found');
    if (vendor.mergedIntoId) {
      throw new AppException(
        'CONFLICT',
        'This vendor was merged into another. Pay that vendor',
      );
    }
    const payment = await tx.payment.create({
      data: {
        organizationId,
        paymentNumber,
        vendorId: dto.vendorId,
        paymentDate: new Date(`${dto.paymentDate}T00:00:00Z`),
        amount: amount.toString(),
        currency: dto.currency,
        method: dto.method ?? PaymentMethod.BANK_TRANSFER,
        reference: dto.reference || null,
        bankTxnRef: dto.bankTxnRef || null,
        notes: dto.notes || null,
        idempotencyKey,
        createdById: userId,
      },
    });
    await this.audit.log(
      {
        organizationId,
        actorId: userId,
        action: 'payment.create',
        entityType: 'Payment',
        entityId: payment.id,
        after: {
          paymentNumber,
          vendorId: dto.vendorId,
          paymentDate: dto.paymentDate,
          amount: amount.toString(),
          currency: dto.currency,
        },
        correlationId: context.requestId,
        ip: context.ip,
      },
      tx,
    );
    if (dto.allocations?.length) {
      await this.allocations.apply(
        tx,
        user,
        payment,
        dto.allocations,
        { ...dto, idempotencyKey },
        context,
      );
    }
    return payment.id;
  }

  /** Only a payment with nothing applied to it can be voided. */
  async void(
    user: AuthUser,
    paymentId: string,
    reason: string,
    context: RequestContext,
  ): Promise<void> {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    await db.$transaction(async (tx) => {
      await this.locks.payment(tx, organizationId, paymentId);
      const payment = await tx.payment.findFirst({ where: { id: paymentId } });
      if (!payment) throw paymentNotFound();
      assertMayReverse(user, payment);
      if (payment.status === 'VOID') {
        throw new AppException('CONFLICT', 'The payment is already void');
      }
      const active = await tx.paymentAllocation.count({
        where: { paymentId, reversedAt: null },
      });
      if (active) {
        throw new AppException(
          'CONFLICT',
          'Reverse the allocations before voiding the payment',
        );
      }
      const matched = await tx.reconciliationMatch.count({
        where: { paymentId, status: 'CONFIRMED' },
      });
      if (matched) {
        throw new AppException(
          'CONFLICT',
          'Reverse the bank match before voiding the payment',
        );
      }
      await tx.payment.updateMany({
        where: { id: paymentId },
        data: { status: 'VOID' },
      });
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'payment.void',
          entityType: 'Payment',
          entityId: paymentId,
          before: { status: payment.status },
          after: { status: 'VOID', reason },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    }, MONEY_TRANSACTION);
  }

  private async replayed(
    tx: OrgTransaction,
    idempotencyKey: string,
    dto: CreatePaymentDto,
  ): Promise<string | null> {
    const row = await tx.payment.findFirst({ where: { idempotencyKey } });
    if (!row) return null;
    const same =
      row.vendorId === dto.vendorId &&
      row.currency === dto.currency &&
      row.paymentDate.toISOString().slice(0, 10) === dto.paymentDate &&
      Money.fromDecimal(row.amount).eq(Money.parse(dto.amount));
    if (!same) {
      throw new AppException(
        'CONFLICT',
        'This Idempotency-Key was already used for a different request',
      );
    }
    return row.id;
  }
}
