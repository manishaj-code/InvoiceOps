// How far the money paid on an invoice has been found on a bank statement. Derived on read
// from confirmed matches, so it cannot drift from the reconciliation screen.
import { PaymentRecordStatus, PaymentStatus, Prisma } from '@prisma/client';
import { Money } from '../common/money/money';
import { sumMatched } from '../reconciliation/match-store';

export type ReconciliationStatus =
  'NOT_RECONCILED' | 'PARTIALLY_RECONCILED' | 'RECONCILED';

export const RECONCILIATION_ALLOCATIONS = {
  where: {
    reversedAt: null,
    payment: { status: PaymentRecordStatus.RECORDED },
  },
  select: {
    payment: {
      select: {
        amount: true,
        matches: {
          where: { status: 'CONFIRMED' },
          select: { matchedAmount: true },
        },
      },
    },
  },
} satisfies Prisma.Invoice$allocationsArgs;

interface AllocatedPayment {
  amount: { toFixed(): string };
  matches: { matchedAmount: { toFixed(): string } | null }[];
}

/**
 * RECONCILED needs the invoice settled and every payment on it matched in full. A payment
 * shared by several invoices counts for each only once the whole payment is matched.
 */
export function reconciliationStatus(invoice: {
  paymentStatus: PaymentStatus;
  allocations: { payment: AllocatedPayment }[];
}): ReconciliationStatus {
  const matched = invoice.allocations.map(({ payment }) => ({
    some: sumMatched(payment.matches),
    all: Money.fromDecimal(payment.amount),
  }));
  if (!matched.some(({ some }) => some.cmp(Money.zero()) > 0)) {
    return 'NOT_RECONCILED';
  }
  const settled =
    invoice.paymentStatus === PaymentStatus.PAID ||
    invoice.paymentStatus === PaymentStatus.OVERPAID;
  return settled && matched.every(({ some, all }) => some.cmp(all) >= 0)
    ? 'RECONCILED'
    : 'PARTIALLY_RECONCILED';
}
