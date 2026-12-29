// The allocation rules of docs/15 as pure functions; the services hold the row
// locks that make their inputs current.
import type {
  ApprovalStatus,
  PaymentStatus,
  ProcessingStatus,
} from '@prisma/client';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import { Money } from '../common/money/money';

export interface PayableInvoice {
  invoiceNumber: string | null;
  vendorId: string | null;
  currency: string | null;
  processingStatus: ProcessingStatus;
  approvalStatus: ApprovalStatus;
  paymentStatus: PaymentStatus;
  totalAmount: unknown;
}

const label = (invoice: PayableInvoice) =>
  invoice.invoiceNumber ? `Invoice ${invoice.invoiceNumber}` : 'The invoice';

/** Why money cannot be applied to the invoice at all, or null. */
export function notPayableReason(invoice: PayableInvoice): string | null {
  if (invoice.processingStatus !== 'SUCCEEDED') return 'has not been processed';
  if (invoice.approvalStatus !== 'APPROVED') return 'is not approved';
  if (invoice.paymentStatus === 'VOID') return 'is void';
  if (invoice.totalAmount === null) return 'has no total amount';
  return null;
}

export function assertPayable(
  invoice: PayableInvoice,
  payment: { currency: string; vendorId: string | null },
): void {
  const reason = notPayableReason(invoice);
  if (reason) {
    throw new AppException(
      'INVOICE_NOT_PAYABLE',
      `${label(invoice)} ${reason}`,
    );
  }
  if (invoice.vendorId && invoice.vendorId !== payment.vendorId) {
    throw new AppException(
      'INVOICE_NOT_PAYABLE',
      `${label(invoice)} belongs to another vendor`,
    );
  }
  if (invoice.currency !== payment.currency) {
    throw new AppException(
      'CURRENCY_MISMATCH',
      `${label(invoice)} is in ${invoice.currency ?? 'no currency'}, the payment in ${payment.currency}`,
    );
  }
}

export function assertPositive(amount: Money): void {
  if (amount.cmp(Money.zero()) <= 0) {
    throw new AppException('VALIDATION_FAILED', 'An amount must be above zero');
  }
}

export function assertWithinPayment(
  paymentAmount: Money,
  alreadyAllocated: Money,
  requested: Money,
): void {
  if (alreadyAllocated.add(requested).cmp(paymentAmount) > 0) {
    throw new AppException(
      'ALLOCATION_EXCEEDS_PAYMENT',
      `Only ${paymentAmount.sub(alreadyAllocated).toString()} of the payment is unallocated`,
    );
  }
}

export interface AllocationPart {
  amount: Money;
  isOverpaymentCredit: boolean;
}

/**
 * Splits an amount into what settles the invoice and, when explicitly allowed
 * with a reason, the surplus recorded as an overpayment credit.
 */
export function splitAllocation(
  amount: Money,
  outstanding: Money,
  options: { allowOverpayment?: boolean; reason?: string },
): AllocationPart[] {
  assertPositive(amount);
  const owed = outstanding.cmp(Money.zero()) > 0 ? outstanding : Money.zero();
  if (amount.cmp(owed) <= 0) return [{ amount, isOverpaymentCredit: false }];

  if (!options.allowOverpayment) {
    throw new AppException(
      'ALLOCATION_EXCEEDS_OUTSTANDING',
      `Only ${owed.toString()} is outstanding on the invoice`,
    );
  }
  if (!options.reason) {
    throw new AppException(
      'VALIDATION_FAILED',
      'A reason is required to overpay an invoice',
    );
  }
  const surplus = { amount: amount.sub(owed), isOverpaymentCredit: true };
  return owed.cmp(Money.zero()) > 0
    ? [{ amount: owed, isOverpaymentCredit: false }, surplus]
    : [surplus];
}

/** Administrators always; others only their own entry, on the day (UTC). */
export function assertMayReverse(
  user: Pick<AuthUser, 'userId' | 'role'>,
  entry: { createdById: string; createdAt: Date },
  now: Date = new Date(),
): void {
  if (user.role === 'ADMIN') return;
  const day = (value: Date) => value.toISOString().slice(0, 10);
  if (entry.createdById !== user.userId || day(entry.createdAt) !== day(now)) {
    throw new AppException(
      'FORBIDDEN',
      'You can only undo your own entry on the day it was made. Ask an administrator',
    );
  }
}
