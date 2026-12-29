// An invoice's settlement, recomputed from its rows. `Invoice.allocatedAmount`
// and `paymentStatus` are caches written only from here.
import { Money } from '../common/money/money';
import type { OrgTransaction } from '../prisma/tenant-prisma';
import { computePaymentStatus } from './payment-status';

export interface Settlement {
  total: Money | null;
  allocated: Money;
  adjustments: Money;
  outstanding: Money | null;
}

export async function loadSettlement(
  tx: OrgTransaction,
  invoiceId: string,
  total: { toFixed(): string } | null,
): Promise<Settlement> {
  // One after the other: a transaction has a single connection.
  const allocations = await tx.paymentAllocation.aggregate({
    where: { invoiceId, reversedAt: null },
    _sum: { amount: true },
  });
  const adjustments = await tx.invoiceAdjustment.aggregate({
    where: { invoiceId },
    _sum: { amount: true },
  });
  const money = (value: { toFixed(): string } | null) =>
    value ? Money.fromDecimal(value) : Money.zero();
  const allocated = money(allocations._sum.amount);
  const adjusted = money(adjustments._sum.amount);
  const totalAmount = total ? Money.fromDecimal(total) : null;
  return {
    total: totalAmount,
    allocated,
    adjustments: adjusted,
    outstanding: computePaymentStatus(totalAmount, allocated, [adjusted])
      .outstanding,
  };
}

/** Call inside the transaction that changed an allocation or adjustment. */
export async function recalculateInvoice(
  tx: OrgTransaction,
  invoiceId: string,
): Promise<void> {
  const invoice = await tx.invoice.findFirstOrThrow({
    where: { id: invoiceId },
    select: { totalAmount: true, paymentStatus: true },
  });
  const { total, allocated, adjustments } = await loadSettlement(
    tx,
    invoiceId,
    invoice.totalAmount,
  );
  await tx.invoice.updateMany({
    where: { id: invoiceId },
    data: {
      allocatedAmount: allocated.toString(),
      // VOID is an explicit action and is never derived away.
      ...(invoice.paymentStatus !== 'VOID' && {
        paymentStatus: computePaymentStatus(total, allocated, [adjustments])
          .status,
      }),
    },
  });
}
