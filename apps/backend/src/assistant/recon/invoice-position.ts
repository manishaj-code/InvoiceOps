// Where one invoice stands, and whether one bank row may settle it. The comparison card and
// the confirmations use the same answer; the reconciliation and payment services check every
// rule again when something is written.
import { Injectable } from '@nestjs/common';
import { Money } from '../../common/money/money';
import { notPayableReason } from '../../payments/allocation-rules';
import { computePaymentStatus } from '../../payments/payment-status';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { isoDate } from '../../reconciliation/match-store';
import {
  CREDIT_REASON,
  positive,
  sameAmountPayments,
  type OpenPayment,
  type TxnView,
} from './transaction-options';

export interface InvoicePosition {
  id: string;
  invoiceNumber: string | null;
  vendorId: string | null;
  vendorName: string | null;
  currency: string | null;
  total: Money | null;
  /** Money applied by allocations that are not reversed. */
  allocated: Money;
  /** Null when the invoice has no total. */
  outstanding: Money | null;
  paymentStatus: string;
  approvalStatus: string;
  invoiceDate: string | null;
  dueDate: string | null;
  allocations: { paymentNumber: string; date: string; amount: string }[];
  /** Why no money can be applied to it at all, or null. */
  notPayable: string | null;
}

@Injectable()
export class InvoicePositions {
  constructor(private readonly tenant: TenantPrisma) {}

  /** In the order asked for; an id of another organization is left out. */
  async load(
    organizationId: string,
    ids: string[],
  ): Promise<InvoicePosition[]> {
    const rows = await this.tenant.forOrg(organizationId).invoice.findMany({
      where: { id: { in: ids }, deletedAt: null },
      include: {
        vendor: { select: { name: true } },
        adjustments: { select: { amount: true } },
        allocations: {
          where: { reversedAt: null },
          include: {
            payment: { select: { paymentNumber: true, paymentDate: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    return ids.flatMap((id) => {
      const row = rows.find((found) => found.id === id);
      if (!row) return [];
      const total = row.totalAmount ? Money.fromDecimal(row.totalAmount) : null;
      const allocated = Money.fromDecimal(row.allocatedAmount);
      const { outstanding, status } = computePaymentStatus(
        total,
        allocated,
        row.adjustments.map((a) => Money.fromDecimal(a.amount)),
      );
      return [
        {
          id: row.id,
          invoiceNumber: row.invoiceNumber,
          vendorId: row.vendorId,
          vendorName: row.vendor?.name ?? null,
          currency: row.currency,
          total,
          allocated,
          outstanding,
          paymentStatus: row.paymentStatus === 'VOID' ? 'VOID' : status,
          approvalStatus: row.approvalStatus,
          invoiceDate: row.invoiceDate ? isoDate(row.invoiceDate) : null,
          dueDate: row.dueDate ? isoDate(row.dueDate) : null,
          allocations: row.allocations.map((allocation) => ({
            paymentNumber: allocation.payment.paymentNumber,
            date: isoDate(allocation.payment.paymentDate),
            amount: Money.fromDecimal(allocation.amount).toString(),
          })),
          notPayable: notPayableReason(row),
        },
      ];
    });
  }
}

export const numberOf = (invoice: { invoiceNumber: string | null }) =>
  invoice.invoiceNumber ?? 'the unnumbered invoice';

/** Why money in `currency` cannot go to the invoice, or null. */
export function cannotSettle(
  invoice: InvoicePosition,
  currency: string,
): string | null {
  if (invoice.notPayable) return `The invoice ${invoice.notPayable}.`;
  if (invoice.currency !== currency) {
    return `The invoice is in ${invoice.currency ?? 'no currency'}, the bank row in ${currency}. Different currencies are never matched.`;
  }
  if (!invoice.outstanding || !positive(invoice.outstanding)) {
    return 'Nothing is outstanding on the invoice.';
  }
  return null;
}

/** Why no new payment may be recorded from this row, or null. */
export function cannotRecord(view: TxnView, payments: OpenPayment[]) {
  if (view.creditForReview) return CREDIT_REASON;
  if (!positive(Money.parse(view.unmatchedAmount))) {
    return 'The bank row is already fully matched.';
  }
  if (view.matches.some((m) => m.status === 'SUGGESTED')) {
    return 'A suggested match is waiting on this row. Confirm or reject it first.';
  }
  if (sameAmountPayments(view, payments).length > 0) {
    return 'A recorded payment of this amount is not matched to the bank yet, so no second payment is recorded. Match that payment instead.';
  }
  return null;
}
