// One invoice's settlement: what was applied, what is owed, and the
// administrator's adjustments (docs/15).
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import { memberNames } from '../users/member-names';
import { notPayableReason } from './allocation-rules';
import type { AdjustmentDto } from './dto/payment.dto';
import { loadSettlement, recalculateInvoice } from './invoice-settlement';
import { allocationView } from './payment.views';
import { MONEY_TRANSACTION, RowLocks } from './row-locks.service';

const notFound = () => new AppException('NOT_FOUND', 'Invoice not found');

@Injectable()
export class InvoicePaymentsService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly locks: RowLocks,
    private readonly audit: AuditService,
  ) {}

  async summary(organizationId: string, invoiceId: string) {
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
    });
    if (!invoice) throw notFound();

    const [allocations, adjustments] = await Promise.all([
      db.paymentAllocation.findMany({
        where: { invoiceId },
        include: {
          payment: {
            select: {
              id: true,
              paymentNumber: true,
              paymentDate: true,
              reference: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      db.invoiceAdjustment.findMany({
        where: { invoiceId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const actor = await memberNames(db, [
      ...allocations.flatMap((a) => [a.createdById, a.reversedById]),
      ...adjustments.map((a) => a.approvedById),
    ]);
    const settlement = await loadSettlement(db, invoiceId, invoice.totalAmount);
    const reason = notPayableReason(invoice);
    return {
      invoiceId,
      currency: invoice.currency,
      vendorId: invoice.vendorId,
      total: settlement.total?.toString() ?? null,
      allocated: settlement.allocated.toString(),
      adjusted: settlement.adjustments.toString(),
      outstanding: settlement.outstanding?.toString() ?? null,
      paymentStatus: invoice.paymentStatus,
      payable: reason === null,
      notPayableReason: reason,
      allocations: allocations.map((allocation) => ({
        ...allocationView(allocation, actor),
        payment: {
          ...allocation.payment,
          paymentDate: allocation.payment.paymentDate
            .toISOString()
            .slice(0, 10),
        },
      })),
      adjustments: adjustments.map((row) => ({
        id: row.id,
        amount: Money.fromDecimal(row.amount).toString(),
        reason: row.reason,
        createdBy: actor(row.approvedById),
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async adjust(
    user: AuthUser,
    invoiceId: string,
    dto: AdjustmentDto,
    context: RequestContext,
  ): Promise<void> {
    const db = this.tenant.forOrg(user.organizationId);
    await db.$transaction(
      (tx) => this.adjustWithin(tx, user, invoiceId, dto, context),
      MONEY_TRANSACTION,
    );
  }

  /** `adjust` as one step of a larger transaction. The caller checks the permission. */
  async adjustWithin(
    tx: OrgTransaction,
    user: AuthUser,
    invoiceId: string,
    dto: AdjustmentDto,
    context: RequestContext,
  ): Promise<void> {
    const { organizationId, userId } = user;
    const amount = Money.parse(dto.amount);
    if (amount.eq(Money.zero())) {
      throw new AppException('VALIDATION_FAILED', 'An adjustment cannot be 0');
    }
    await this.locks.invoices(tx, organizationId, [invoiceId]);
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
    });
    if (!invoice) throw notFound();
    const reason = notPayableReason(invoice);
    if (reason) {
      throw new AppException('INVOICE_NOT_PAYABLE', `The invoice ${reason}`);
    }
    const { outstanding } = await loadSettlement(
      tx,
      invoiceId,
      invoice.totalAmount,
    );
    // Writing off more than is owed would invent a credit.
    if (amount.cmp(Money.zero()) > 0 && amount.cmp(outstanding!) > 0) {
      throw new AppException(
        'ALLOCATION_EXCEEDS_OUTSTANDING',
        `Only ${outstanding!.toString()} is outstanding on the invoice`,
      );
    }
    await tx.invoiceAdjustment.create({
      data: {
        organizationId,
        invoiceId,
        amount: amount.toString(),
        reason: dto.reason,
        approvedById: userId,
      },
    });
    await recalculateInvoice(tx, invoiceId);
    await this.audit.log(
      {
        organizationId,
        actorId: userId,
        action: 'adjustment.create',
        entityType: 'Invoice',
        entityId: invoiceId,
        before: { outstanding: outstanding!.toString() },
        after: { amount: amount.toString(), reason: dto.reason },
        correlationId: context.requestId,
        ip: context.ip,
      },
      tx,
    );
  }
}
