// One sum of money across several invoices, in the order they were named. Pure.
import { Money } from '../../common/money/money';
import { AppException } from '../../common/exceptions/app.exception';
import { numberOf, type InvoicePosition } from './invoice-position';
import { positive, smaller } from './transaction-options';

/** A split names at most this many invoices, which also bounds the confirmation token. */
export const MAX_SPLIT = 5;

export interface SplitLine {
  invoice: InvoicePosition;
  amount: Money;
}

/**
 * Each invoice takes what it owes while money lasts. Refused when an invoice cannot be paid
 * or would get nothing: the person then sees a different result from the one they asked for.
 */
export function splitAcross(
  available: Money,
  currency: string,
  invoices: InvoicePosition[],
): { lines: SplitLine[]; leftover: Money } {
  if (invoices.length > MAX_SPLIT) {
    throw new AppException(
      'VALIDATION_FAILED',
      `Name at most ${MAX_SPLIT} invoices at a time`,
    );
  }
  if (new Set(invoices.map((i) => i.vendorId)).size > 1) {
    throw new AppException(
      'INVOICE_NOT_PAYABLE',
      'One payment goes to one vendor. These invoices belong to different vendors',
    );
  }
  let left = available;
  const lines = invoices.map((invoice) => {
    if (invoice.notPayable || invoice.currency !== currency) {
      throw new AppException(
        'INVOICE_NOT_PAYABLE',
        invoice.notPayable
          ? `${numberOf(invoice)} ${invoice.notPayable}`
          : `${numberOf(invoice)} is in ${invoice.currency ?? 'no currency'}, the money in ${currency}`,
      );
    }
    if (!invoice.outstanding || !positive(invoice.outstanding)) {
      throw new AppException(
        'INVOICE_NOT_PAYABLE',
        `Nothing is outstanding on ${numberOf(invoice)}`,
      );
    }
    const amount = smaller(left, invoice.outstanding);
    if (!positive(amount)) {
      throw new AppException(
        'ALLOCATION_EXCEEDS_PAYMENT',
        `The money is used up before ${numberOf(invoice)}. Name fewer invoices`,
      );
    }
    left = left.sub(amount);
    return { invoice, amount };
  });
  return { lines, leftover: left };
}
