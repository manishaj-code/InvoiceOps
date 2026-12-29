/**
 * The allocation form's live totals and guards. The same rules are enforced by
 * the API under row locks (docs/15); this only explains them before sending.
 */
import type { AllocationRequest } from '@/types/payments';
import { apiCents, fromCents, parseCents } from '@/utils/money';

export interface AllocationDraft {
  key: number;
  invoiceId: string;
  amount: string;
}

export interface OverpaymentChoice {
  allow: boolean;
  reason: string;
}

export interface AllocationCheck {
  /** One entry per row; null when the row is fine. */
  rowErrors: (string | null)[];
  allocated: bigint;
  /** Null while the available amount is not yet a valid number. */
  remaining: bigint | null;
  overpays: boolean;
  /** Why the whole allocation cannot be sent, or null. */
  blocker: string | null;
}

export function checkAllocations(
  available: bigint | null,
  rows: AllocationDraft[],
  /** Outstanding amount per invoice, for those already loaded. */
  outstanding: ReadonlyMap<string, string | null>,
  overpayment: OverpaymentChoice,
): AllocationCheck {
  let allocated = 0n;
  let overpays = false;
  const rowErrors = rows.map((row, index) => {
    if (!row.invoiceId) return 'Choose an invoice';
    if (rows.findIndex((other) => other.invoiceId === row.invoiceId) !== index) {
      return 'This invoice is already listed';
    }
    const amount = parseCents(row.amount);
    if (amount === null) return 'Enter an amount with at most 2 decimals';
    if (amount === 0n) return 'The amount must be above zero';
    allocated += amount;
    const owed = outstanding.get(row.invoiceId);
    if (owed === undefined || owed === null) return 'Checking what is outstanding…';
    if (amount > apiCents(owed)) overpays = true;
    return null;
  });

  const remaining = available === null ? null : available - allocated;
  let blocker: string | null = null;
  if (rowErrors.some(Boolean)) blocker = 'Complete the allocation rows';
  else if (remaining !== null && remaining < 0n) {
    blocker = `The allocations exceed the available amount by ${fromCents(-remaining)}`;
  } else if (overpays && !overpayment.allow) {
    blocker = 'An amount is more than the invoice owes. Allow the overpayment or lower it';
  } else if (overpays && !overpayment.reason.trim()) {
    blocker = 'Give a reason for the overpayment';
  }
  return { rowErrors, allocated, remaining, overpays, blocker };
}

export function toAllocationRequest(
  rows: AllocationDraft[],
  check: AllocationCheck,
  overpayment: OverpaymentChoice,
): AllocationRequest {
  return {
    allocations: rows.map(({ invoiceId, amount }) => ({
      invoiceId,
      amount: fromCents(apiCents(amount)),
    })),
    ...(check.overpays && {
      allowOverpayment: true,
      reason: overpayment.reason.trim(),
    }),
  };
}

/** What one row may take: the available amount less the other rows' amounts. */
export function availableFor(
  available: bigint | null,
  rows: AllocationDraft[],
  key: number,
): bigint | null {
  if (available === null) return null;
  return rows
    .filter((row) => row.key !== key)
    .reduce((left, row) => left - (parseCents(row.amount) ?? 0n), available);
}

/** What to offer first: all that is owed, limited to what is still available. */
export function suggestedAmount(outstanding: string, available: bigint | null): string {
  const owed = apiCents(outstanding);
  const amount = available !== null && available < owed ? available : owed;
  return amount > 0n ? fromCents(amount) : '';
}
