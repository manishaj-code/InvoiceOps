// API shapes for payments: money as decimal strings, dates as YYYY-MM-DD.
import { Prisma } from '@prisma/client';
import { Money } from '../common/money/money';

export const PAYMENT_INCLUDE = {
  vendor: { select: { id: true, name: true } },
  allocations: {
    where: { reversedAt: null },
    select: { amount: true },
  },
  matches: {
    where: { status: { in: ['SUGGESTED', 'CONFIRMED'] } },
    select: { status: true, matchedAmount: true },
  },
} satisfies Prisma.PaymentInclude;

type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof PAYMENT_INCLUDE }>;

export type PaymentReconciliationStatus =
  'UNMATCHED' | 'SUGGESTED' | 'PARTIALLY_MATCHED' | 'MATCHED';

/**
 * How far a payment has been matched to the bank statement. Only live matches
 * count (rejected and reversed ones are filtered out by the include). A
 * confirmed match without an amount is taken to cover the whole payment.
 */
export function reconciliationStatus(
  amount: Money,
  matches: PaymentRow['matches'],
): PaymentReconciliationStatus {
  const confirmed = matches.filter((m) => m.status === 'CONFIRMED');
  if (confirmed.length) {
    const covered = confirmed.reduce(
      (sum, m) =>
        m.matchedAmount ? sum.add(Money.fromDecimal(m.matchedAmount)) : amount,
      Money.zero(),
    );
    return covered.cmp(amount) >= 0 ? 'MATCHED' : 'PARTIALLY_MATCHED';
  }
  return matches.length ? 'SUGGESTED' : 'UNMATCHED';
}

export function paymentSummary(row: PaymentRow) {
  const amount = Money.fromDecimal(row.amount);
  const allocated = row.allocations.reduce(
    (sum, item) => sum.add(Money.fromDecimal(item.amount)),
    Money.zero(),
  );
  // A voided payment has nothing left to allocate.
  const unallocated =
    row.status === 'VOID' ? Money.zero() : amount.sub(allocated);
  return {
    id: row.id,
    paymentNumber: row.paymentNumber,
    vendor: row.vendor,
    paymentDate: row.paymentDate.toISOString().slice(0, 10),
    amount: amount.toString(),
    currency: row.currency,
    method: row.method,
    reference: row.reference,
    bankTxnRef: row.bankTxnRef,
    status: row.status,
    allocatedAmount: allocated.toString(),
    unallocatedAmount: unallocated.toString(),
    reconciliationStatus: reconciliationStatus(amount, row.matches),
    isDemo: row.isDemo,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface AllocationRow {
  id: string;
  paymentId: string;
  invoiceId: string;
  amount: { toFixed(): string };
  isOverpaymentCredit: boolean;
  createdById: string;
  createdAt: Date;
  reversedAt: Date | null;
  reversedById: string | null;
  reversalReason: string | null;
}

export type Actor = { id: string; name: string } | null;

export function allocationView(
  row: AllocationRow,
  actor: (id: string | null) => Actor,
) {
  return {
    id: row.id,
    paymentId: row.paymentId,
    invoiceId: row.invoiceId,
    amount: Money.fromDecimal(row.amount).toString(),
    isOverpaymentCredit: row.isOverpaymentCredit,
    createdBy: actor(row.createdById),
    createdAt: row.createdAt.toISOString(),
    reversedAt: row.reversedAt?.toISOString() ?? null,
    reversedBy: actor(row.reversedById),
    reversalReason: row.reversalReason,
  };
}
