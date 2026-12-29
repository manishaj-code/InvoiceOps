// Applying and reversing payment money on invoices (docs/15). Everything runs in
// one transaction holding row locks on the payment and then the invoices.
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import {
  assertMayReverse,
  assertPayable,
  assertPositive,
  assertWithinPayment,
  splitAllocation,
} from './allocation-rules';
import type { AllocateDto, AllocationItemDto } from './dto/payment.dto';
import { loadSettlement, recalculateInvoice } from './invoice-settlement';
import { MONEY_TRANSACTION, RowLocks } from './row-locks.service';

/** `#` is not accepted from clients, so this cannot collide with their keys. */
const SURPLUS_SUFFIX = '#surplus';

export interface AllocationTarget {
  id: string;
  amount: { toFixed(): string };
  currency: string;
  vendorId: string | null;
  status: string;
}

export interface ApplyOptions {
  allowOverpayment?: boolean;
  reason?: string;
  idempotencyKey?: string;
}

export const paymentNotFound = () =>
  new AppException('NOT_FOUND', 'Payment not found');

@Injectable()
export class AllocationService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly locks: RowLocks,
    private readonly audit: AuditService,
  ) {}

  /** A repeated request with the same key changes nothing. */
  async allocate(
    user: AuthUser,
    paymentId: string,
    dto: AllocateDto,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ): Promise<void> {
    const { organizationId } = user;
    const db = this.tenant.forOrg(organizationId);
    await db.$transaction(async (tx) => {
      await this.locks.payment(tx, organizationId, paymentId);
      const payment = await tx.payment.findFirst({ where: { id: paymentId } });
      if (!payment) throw paymentNotFound();
      if (
        idempotencyKey &&
        (await this.isReplay(tx, paymentId, idempotencyKey, dto.allocations))
      ) {
        return;
      }
      await this.apply(
        tx,
        user,
        payment,
        dto.allocations,
        { ...dto, idempotencyKey },
        context,
      );
    }, MONEY_TRANSACTION);
  }

  /** The caller holds the lock on the payment, or has just created it. */
  async apply(
    tx: OrgTransaction,
    user: AuthUser,
    payment: AllocationTarget,
    items: AllocationItemDto[],
    options: ApplyOptions,
    context: RequestContext,
  ): Promise<void> {
    const { organizationId, userId } = user;
    if (payment.status === 'VOID') {
      throw new AppException(
        'INVALID_STATE_TRANSITION',
        'A voided payment cannot be allocated',
      );
    }
    const ids = items.map((item) => item.invoiceId);
    if (new Set(ids).size !== ids.length) {
      throw new AppException(
        'VALIDATION_FAILED',
        'An invoice can appear only once in a request',
      );
    }
    const requested = items.map((item) => ({
      invoiceId: item.invoiceId,
      amount: Money.parse(item.amount),
    }));
    requested.forEach((item) => assertPositive(item.amount));

    await this.locks.invoices(tx, organizationId, ids);
    const invoices = await tx.invoice.findMany({
      where: { id: { in: ids }, deletedAt: null },
    });
    if (invoices.length !== ids.length) {
      throw new AppException('NOT_FOUND', 'Invoice not found');
    }
    const used = await tx.paymentAllocation.aggregate({
      where: { paymentId: payment.id, reversedAt: null },
      _sum: { amount: true },
    });
    assertWithinPayment(
      Money.fromDecimal(payment.amount),
      used._sum.amount ? Money.fromDecimal(used._sum.amount) : Money.zero(),
      requested.reduce((sum, item) => sum.add(item.amount), Money.zero()),
    );

    for (const item of requested) {
      const invoice = invoices.find((row) => row.id === item.invoiceId)!;
      assertPayable(invoice, payment);
      const { outstanding } = await loadSettlement(
        tx,
        invoice.id,
        invoice.totalAmount,
      );
      const parts = splitAllocation(item.amount, outstanding!, options);
      for (const part of parts) {
        const key = options.idempotencyKey;
        await tx.paymentAllocation.create({
          data: {
            organizationId,
            paymentId: payment.id,
            invoiceId: invoice.id,
            amount: part.amount.toString(),
            isOverpaymentCredit: part.isOverpaymentCredit,
            idempotencyKey:
              key && part.isOverpaymentCredit ? key + SURPLUS_SUFFIX : key,
            createdById: userId,
          },
        });
      }
      await recalculateInvoice(tx, invoice.id);
      const surplus = parts.find((part) => part.isOverpaymentCredit);
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'allocation.create',
          entityType: 'Invoice',
          entityId: invoice.id,
          after: {
            paymentId: payment.id,
            amount: item.amount.toString(),
            ...(surplus && {
              overpaymentCredit: surplus.amount.toString(),
              reason: options.reason,
            }),
          },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    }
  }

  async reverse(
    user: AuthUser,
    paymentId: string,
    allocationId: string,
    reason: string,
    context: RequestContext,
  ): Promise<void> {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    await db.$transaction(async (tx) => {
      await this.locks.payment(tx, organizationId, paymentId);
      const row = await tx.paymentAllocation.findFirst({
        where: { id: allocationId, paymentId },
      });
      if (!row) throw new AppException('NOT_FOUND', 'Allocation not found');
      assertMayReverse(user, row);
      if (row.reversedAt) {
        throw new AppException(
          'CONFLICT',
          'The allocation is already reversed',
        );
      }
      await this.locks.invoices(tx, organizationId, [row.invoiceId]);
      await tx.paymentAllocation.updateMany({
        where: { id: allocationId },
        data: {
          reversedAt: new Date(),
          reversedById: userId,
          reversalReason: reason,
        },
      });
      await recalculateInvoice(tx, row.invoiceId);
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'allocation.reverse',
          entityType: 'Invoice',
          entityId: row.invoiceId,
          before: { paymentId, amount: row.amount.toFixed(2) },
          after: { paymentId, allocationId, reason },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    }, MONEY_TRANSACTION);
  }

  /** True when this key already recorded exactly these amounts. */
  private async isReplay(
    tx: OrgTransaction,
    paymentId: string,
    key: string,
    items: AllocationItemDto[],
  ): Promise<boolean> {
    const rows = await tx.paymentAllocation.findMany({
      where: {
        paymentId,
        idempotencyKey: { in: [key, key + SURPLUS_SUFFIX] },
      },
    });
    if (!rows.length) return false;
    const same =
      new Set(rows.map((row) => row.invoiceId)).size === items.length &&
      items.every((item) =>
        rows
          .filter((row) => row.invoiceId === item.invoiceId)
          .reduce(
            (sum, r) => sum.add(Money.fromDecimal(r.amount)),
            Money.zero(),
          )
          .eq(Money.parse(item.amount)),
      );
    if (!same) {
      throw new AppException(
        'CONFLICT',
        'This Idempotency-Key was already used for a different request',
      );
    }
    return true;
  }
}
