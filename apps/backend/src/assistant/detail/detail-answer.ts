// The sentence at the top of the detail card. Pure and deterministic: every value in it is
// copied from a record, and a value that does not exist is said to be missing.
import type { AssistantInvoice } from '../assistant.types';
import type { Aspect } from './aspects';
import type { DetailRecords } from './detail.types';

type Facts = DetailRecords & { invoice: AssistantInvoice; today: string };

const NO_PAYMENT_ACCESS = 'Your role cannot see payment records.';

const STATUS: Record<AssistantInvoice['displayStatus'], string> = {
  UPLOADED: 'uploaded and waiting to be processed',
  PROCESSING: 'still being processed',
  FAILED: 'not extracted: processing failed',
  EXTRACTED: 'extracted and not yet approved',
  NEEDS_REVIEW: 'waiting for a person to review it',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};

const PAYMENT: Record<AssistantInvoice['paymentStatus'], string> = {
  UNPAID: 'unpaid',
  PARTIALLY_PAID: 'partly paid',
  PAID: 'paid',
  OVERPAID: 'overpaid',
  VOID: 'void',
};

const money = (amount: string, currency: string | null) =>
  currency ? `${currency} ${amount}` : `${amount} (no currency read)`;

const nameOf = (invoice: AssistantInvoice) =>
  invoice.invoiceNumber ?? invoice.fileName;

const value = (invoice: AssistantInvoice, fieldKey: string): string | null =>
  invoice.fields.find((field) => field.fieldKey === fieldKey)?.value ?? null;

function tax({ invoice }: Facts): string {
  const parts = ['cgst', 'sgst', 'igst', 'vat', 'other'].flatMap((kind) => {
    const amount = value(invoice, `tax.${kind}`);
    if (!amount) return [];
    const label = kind === 'other' ? 'other tax' : kind.toUpperCase();
    const rate = value(invoice, `tax.${kind}.rate`);
    return [
      `${label}${rate ? ` at ${rate.replace(/%$/, '')}%` : ''}: ${money(amount, invoice.currency)}`,
    ];
  });
  const listed = parts.length ? ` (${parts.join(', ')})` : '';
  if (invoice.taxTotal) {
    return `The tax on ${nameOf(invoice)} is ${money(invoice.taxTotal, invoice.currency)}${listed}.`;
  }
  return parts.length
    ? `No total tax was read from ${nameOf(invoice)}. Components read: ${parts.join(', ')}.`
    : `No tax amount was read from ${nameOf(invoice)}.`;
}

function dueDate({ invoice, today }: Facts): string {
  if (!invoice.dueDate) return `No due date was read from ${nameOf(invoice)}.`;
  const overdue =
    invoice.displayStatus === 'APPROVED' &&
    invoice.dueDate < today &&
    (invoice.paymentStatus === 'UNPAID' ||
      invoice.paymentStatus === 'PARTIALLY_PAID');
  return `${nameOf(invoice)} is due on ${invoice.dueDate}${overdue ? ' and is overdue' : ''}.`;
}

function approver({ invoice, approvals }: Facts): string {
  const name = nameOf(invoice);
  const decision =
    invoice.displayStatus === 'APPROVED'
      ? { action: 'APPROVED', said: 'approved' }
      : invoice.displayStatus === 'REJECTED'
        ? { action: 'REJECTED', said: 'rejected' }
        : null;
  if (!decision) return `${name} has not been approved.`;
  // Newest first, so an earlier decision that was reopened is not reported.
  const made = approvals.find((entry) => entry.action === decision.action);
  return made
    ? `${name} was ${decision.said} by ${made.by ?? 'a user who is no longer a member'} on ${made.at.slice(0, 10)}.`
    : `${name} is ${decision.said}, but no record says who did it.`;
}

function payment({ invoice, payments }: Facts): string {
  const state = `${nameOf(invoice)} is ${PAYMENT[invoice.paymentStatus]}.`;
  if (!payments) return `${state} ${NO_PAYMENT_ACCESS}`;
  const live = payments.allocations.filter((item) => !item.reversed);
  if (live.length === 0) return `${state} No payment is applied to it.`;
  const listed = live
    .map(
      (item) =>
        `${item.paymentNumber} on ${item.paymentDate} (${money(item.amount, invoice.currency)}${item.reference ? `, reference ${item.reference}` : ''})`,
    )
    .join('; ');
  return `${state} Applied: ${listed}.`;
}

function outstanding({ invoice, payments }: Facts): string {
  const name = nameOf(invoice);
  if (invoice.displayStatus !== 'APPROVED') {
    return `${name} is not payable until it is approved.`;
  }
  if (!payments) return NO_PAYMENT_ACCESS;
  return payments.outstanding === null
    ? `The outstanding amount of ${name} is unknown because no total was read.`
    : `${money(payments.outstanding, invoice.currency)} is outstanding on ${name}.`;
}

function reconciliation({ invoice, matches, mentions }: Facts): string {
  const name = nameOf(invoice);
  if (!matches) return 'Your role cannot see bank reconciliation.';
  const count = (status: string) =>
    matches.filter((match) => match.status === status).length;
  const confirmed = count('CONFIRMED');
  const suggested = count('SUGGESTED');
  const quoted = mentions?.length ?? 0;
  const also = quoted
    ? ` ${quoted} other bank row${quoted === 1 ? ' quotes' : 's quote'} its number without being matched, which does not show it was paid.`
    : '';
  if (confirmed + suggested === 0) {
    return `No bank transaction is matched to a payment of ${name}.${also}`;
  }
  return `${name} has ${confirmed} confirmed and ${suggested} suggested bank match${confirmed + suggested === 1 ? '' : 'es'}.${also}`;
}

const ANSWERS: Record<Aspect, (facts: Facts) => string> = {
  overview: ({ invoice }) =>
    `${nameOf(invoice)} from ${invoice.vendorName ?? 'an unknown vendor'}${
      invoice.totalAmount
        ? ` for ${money(invoice.totalAmount, invoice.currency)}`
        : ''
    } is ${STATUS[invoice.displayStatus]}.`,
  amount: ({ invoice }) =>
    invoice.totalAmount
      ? `The total of ${nameOf(invoice)} is ${money(invoice.totalAmount, invoice.currency)}${
          invoice.subtotal
            ? `, with a subtotal of ${money(invoice.subtotal, invoice.currency)}`
            : ''
        }.`
      : `No total was read from ${nameOf(invoice)}.`,
  tax,
  vendor: ({ invoice }) =>
    invoice.vendorName
      ? `The vendor of ${nameOf(invoice)} is ${invoice.vendorName}.`
      : `No vendor was read from ${nameOf(invoice)}.`,
  due_date: dueDate,
  status: ({ invoice }) =>
    `${nameOf(invoice)} is ${STATUS[invoice.displayStatus]}.`,
  payment,
  approver,
  outstanding,
  reconciliation,
  lines: ({ invoice }) =>
    invoice.lines.length
      ? `${nameOf(invoice)} has ${invoice.lines.length} line item${invoice.lines.length === 1 ? '' : 's'}.`
      : `No line items were read from ${nameOf(invoice)}.`,
  ship_to: ({ invoice }) => {
    const address = value(invoice, 'customer.shipToAddress');
    return address
      ? `${nameOf(invoice)} ships to: ${address}.`
      : `No ship-to address was read from ${nameOf(invoice)}.`;
  },
};

export function answerFor(aspect: Aspect, facts: Facts): string {
  const { invoice } = facts;
  // Without a finished extraction there are no values to answer from.
  if (invoice.error)
    return `${nameOf(invoice)} could not be extracted: ${invoice.error}`;
  if (!invoice.finished) return `${nameOf(invoice)} is still being processed.`;
  return ANSWERS[aspect](facts);
}
