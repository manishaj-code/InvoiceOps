// Turns a found answer into what the person is shown and may confirm. Pure.
import { createHash } from 'node:crypto';
import { Money } from '../common/money/money';
import type { MatchPayment, MatchTxn } from '../reconciliation/matching/score';
import type { OpenInvoice, Proposal, ProposalLine } from './investigator.types';
import type { InvoiceSet } from './search';

export const invoiceLabel = (invoice: { number: string | null }) =>
  invoice.number ?? '(no number)';

export const listed = (names: string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

function identified(
  txn: MatchTxn,
  proposal: Omit<Proposal, 'id' | 'amount' | 'currency'>,
): Proposal {
  const content = {
    ...proposal,
    amount: txn.amount.toString(),
    currency: txn.currency,
  };
  // The wording may change between versions; the facts may not.
  const facts = { ...content, summary: undefined };
  const id = createHash('sha256')
    .update(JSON.stringify([txn.id, facts]))
    .digest('hex')
    .slice(0, 32);
  return { id, ...content };
}

export function paymentProposal(
  txn: MatchTxn,
  payment: MatchPayment,
): Proposal {
  const invoices = payment.invoiceNumbers.length
    ? ` for ${listed(payment.invoiceNumbers)}`
    : '';
  return identified(txn, {
    kind: 'MATCH_PAYMENT',
    summary: `Matches recorded payment ${payment.paymentNumber}${invoices}.`,
    vendorId: null,
    vendorName: payment.vendorName,
    paymentId: payment.id,
    paymentNumber: payment.paymentNumber ?? null,
    lines: [],
    deductionRule: null,
    deductionTotal: Money.zero().toString(),
  });
}

function fromLines(
  txn: MatchTxn,
  kind: 'PAY_INVOICES' | 'PART_PAYMENT',
  invoice: OpenInvoice,
  lines: ProposalLine[],
  deductionRule: string | null,
  deductionTotal: Money,
  summary: string,
): Proposal {
  return identified(txn, {
    kind,
    summary,
    vendorId: invoice.vendorId,
    vendorName: invoice.vendorName,
    paymentId: null,
    paymentNumber: null,
    lines,
    deductionRule,
    deductionTotal: deductionTotal.toString(),
  });
}

export function setProposal(txn: MatchTxn, set: InvoiceSet): Proposal {
  const lines = set.invoices.map((invoice, index) => ({
    invoiceId: invoice.id,
    invoiceNumber: invoice.number,
    outstanding: invoice.outstanding.toString(),
    pay: invoice.outstanding.sub(set.deductions[index]).toString(),
    deduction: set.deductions[index].toString(),
    remaining: Money.zero().toString(),
  }));
  const total = set.deductions.reduce((sum, d) => sum.add(d), Money.zero());
  const less = set.rule
    ? `, less ${total.toString()} ${txn.currency} (${set.rule.name})`
    : '';
  return fromLines(
    txn,
    'PAY_INVOICES',
    set.invoices[0],
    lines,
    set.rule?.name ?? null,
    total,
    `Pays ${listed(set.invoices.map(invoiceLabel))}${less}.`,
  );
}

export function partProposal(txn: MatchTxn, invoice: OpenInvoice): Proposal {
  const remaining = invoice.outstanding.sub(txn.amount);
  return fromLines(
    txn,
    'PART_PAYMENT',
    invoice,
    [
      {
        invoiceId: invoice.id,
        invoiceNumber: invoice.number,
        outstanding: invoice.outstanding.toString(),
        pay: txn.amount.toString(),
        deduction: Money.zero().toString(),
        remaining: remaining.toString(),
      },
    ],
    null,
    Money.zero(),
    `Part payment of ${invoiceLabel(invoice)}; ${remaining.toString()} ${txn.currency} stays open.`,
  );
}
