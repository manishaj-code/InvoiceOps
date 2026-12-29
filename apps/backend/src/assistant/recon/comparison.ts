// One bank row beside one invoice: what agrees, what differs, and what a person could do
// about it. Pure and read-only; nothing here decides anything.
import { Money } from '../../common/money/money';
import { classify, scoreCandidate } from '../../reconciliation/matching/score';
import {
  cannotRecord,
  cannotSettle,
  numberOf,
  type InvoicePosition,
} from './invoice-position';
import type { ComparisonCandidate } from './recon.types';
import {
  decidedPayments,
  manualOption,
  MAX_OPTIONS,
  positive,
  smaller,
  type OpenPayment,
  type TxnView,
} from './transaction-options';

const NO_DATE = '1900-01-01';

export interface ComparisonInput {
  view: TxnView;
  payments: OpenPayment[];
  toleranceDays: number;
}

export function compareRow(
  { view, payments, toleranceDays }: ComparisonInput,
  invoice: InvoicePosition,
): ComparisonCandidate {
  const unmatched = Money.parse(view.unmatchedAmount);
  const sameCurrency = invoice.currency === view.currency;
  const open = !view.creditForReview && positive(unmatched);
  const owed = invoice.outstanding;
  const settleable = cannotSettle(invoice, view.currency);
  const blocked =
    cannotRecord(view, payments) ??
    settleable ??
    (invoice.vendorId ? null : 'The invoice has no vendor.');

  const scored = sameCurrency
    ? scoreCandidate(
        {
          id: view.id,
          date: view.txnDate,
          amount: unmatched,
          currency: view.currency,
          description: view.description ?? '',
          reference: view.reference ?? '',
        },
        {
          id: invoice.id,
          date: invoice.dueDate ?? invoice.invoiceDate ?? NO_DATE,
          remaining: owed ?? Money.zero(),
          currency: view.currency,
          references: [],
          invoiceNumbers: invoice.invoiceNumber ? [invoice.invoiceNumber] : [],
          vendorName: invoice.vendorName,
        },
        toleranceDays,
      )
    : null;

  const decided = decidedPayments(view);
  const applies = (payment: OpenPayment) =>
    payment.invoices.some((i) => i.id === invoice.id);
  const manual = open
    ? payments
        .filter(
          (p) =>
            p.vendorId === invoice.vendorId &&
            p.currency === view.currency &&
            positive(p.unmatched) &&
            !decided.has(p.id) &&
            // Not a payment of some other invoice that merely shares the vendor.
            (applies(p) ||
              p.invoices.length === 0 ||
              p.unmatched.eq(unmatched)),
        )
        // The payment already applied to this invoice first, then the one of this amount.
        .sort(
          (a, b) =>
            Number(applies(b)) - Number(applies(a)) ||
            Number(b.unmatched.eq(unmatched)) -
              Number(a.unmatched.eq(unmatched)),
        )
        .slice(0, MAX_OPTIONS)
    : [];

  const confirmed = new Set(
    view.matches
      .filter((m) => m.status === 'CONFIRMED')
      .map((m) => m.payment?.id),
  );
  const allocate =
    sameCurrency && !settleable
      ? payments.find(
          (p) =>
            confirmed.has(p.id) &&
            p.vendorId === invoice.vendorId &&
            positive(p.unallocated),
        )
      : undefined;

  return {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    vendorName: invoice.vendorName,
    currency: invoice.currency,
    totalAmount: invoice.total?.toString() ?? null,
    allocatedAmount: invoice.allocated.toString(),
    outstanding: owed?.toString() ?? null,
    paymentStatus: invoice.paymentStatus,
    approvalStatus: invoice.approvalStatus,
    allocations: invoice.allocations,
    proposed: !blocked && owed ? smaller(unmatched, owed).toString() : null,
    difference: sameCurrency && owed ? unmatched.sub(owed).toString() : null,
    checks: [
      {
        label: 'currency',
        matched: sameCurrency,
        detail: sameCurrency
          ? `Both are in ${view.currency}`
          : `Bank row ${view.currency}, invoice ${invoice.currency ?? 'no currency'}`,
      },
      // An invoice has no payment reference; its number in the bank text is the comparison.
      ...(scored?.reasons ?? [])
        .filter(({ signal }) => signal !== 'reference')
        .map(({ signal, matched, detail }) => ({
          label: signal,
          matched,
          // The scorer compares with a "payment"; here the other side is the invoice.
          detail:
            signal === 'amount' && !matched
              ? `Bank ${unmatched.toString()}, outstanding ${owed?.toString() ?? 'unknown'} ${view.currency}`
              : detail,
        })),
    ],
    matchClass: scored ? classify(scored) : 'UNMATCHED',
    canRecord: !blocked,
    blocked,
    manualOptions: manual.map((p) => manualOption(p, unmatched)),
    allocate: allocate
      ? {
          paymentId: allocate.id,
          paymentNumber: allocate.paymentNumber,
          amount: smaller(allocate.unallocated, owed!).toString(),
        }
      : null,
  };
}

/** Words for the person when several invoices fit equally. */
export function ambiguity(candidates: ComparisonCandidate[]): string | null {
  const likely = candidates.filter((c) => c.matchClass !== 'UNMATCHED');
  return likely.length > 1
    ? `${likely.length} invoices could fit this row. Nothing is chosen for you; check which one it really is.`
    : null;
}

export const named = (invoices: InvoicePosition[]) =>
  invoices.map(numberOf).join(', ');
