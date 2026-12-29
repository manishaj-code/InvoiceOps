// The single recalculation of an invoice's settlement state (docs/15).
import { PaymentStatus } from '@prisma/client';
import { Money } from '../common/money/money';

export interface PaymentPosition {
  /** null when the invoice has no total yet. */
  outstanding: Money | null;
  status: PaymentStatus;
}

/**
 * `outstanding = total − allocated − Σ adjustments`. Adjustments are signed;
 * positive values reduce what is owed. VOID is an explicit action, never derived.
 */
export function computePaymentStatus(
  total: Money | null,
  allocated: Money,
  adjustments: readonly Money[] = [],
): PaymentPosition {
  if (!total) return { outstanding: null, status: PaymentStatus.UNPAID };

  const settled = adjustments.reduce((sum, value) => sum.add(value), allocated);
  const outstanding = total.sub(settled);
  const touched = settled.cmp(Money.zero()) > 0;
  const balance = outstanding.cmp(Money.zero());

  let status: PaymentStatus = PaymentStatus.UNPAID;
  if (balance < 0 && touched) status = PaymentStatus.OVERPAID;
  else if (balance === 0 && touched) status = PaymentStatus.PAID;
  else if (touched) status = PaymentStatus.PARTIALLY_PAID;

  return { outstanding, status };
}
