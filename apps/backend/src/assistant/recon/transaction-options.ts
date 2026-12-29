// What can be done with one bank row, and why a person is needed otherwise. Pure: the data
// service loads the rows, the reconciliation and payment services still check every rule.
import { MatchClass } from '@prisma/client';
import { Money } from '../../common/money/money';
import { scoreCandidate } from '../../reconciliation/matching/score';
import type { transactionView } from '../../reconciliation/reconciliation.views';
import { classifyInvoice } from '../proposal/propose';
import type {
  AllocateOption,
  InvoiceOption,
  ManualOption,
  MatchedOption,
  SuggestionOption,
  TransactionCardRow,
} from './recon.types';

/** An approved invoice that still owes money. */
export interface PayableOption {
  id: string;
  invoiceNumber: string | null;
  vendorId: string;
  vendorName: string | null;
  currency: string;
  outstanding: Money;
  dates: string[];
}

/** A recorded payment with money not yet matched to the bank or not yet allocated. */
export interface OpenPayment {
  id: string;
  paymentNumber: string;
  vendorId: string | null;
  currency: string;
  unmatched: Money;
  unallocated: Money;
  vendorName: string | null;
  /** Invoices it is applied to. */
  invoices: { id: string; invoiceNumber: string | null }[];
}

export const MAX_OPTIONS = 3;
const NO_DATE = '1900-01-01';

export const CREDIT_REASON =
  'Money received is never matched to a vendor invoice. Review it in Reconciliation.';
export const PAYMENT_EXISTS_REASON =
  'A recorded payment of this amount is not matched to the bank yet, so no second payment is offered. Match that payment to this row, or find matches.';
export const DUPLICATE_REASON =
  'This looks like a payment made twice. Check it in Reconciliation before confirming anything.';
export const NO_INVOICE_REASON =
  'No approved, unpaid invoice fits this row. Splits, overpayments and unapproved invoices are handled in Reconciliation and on the invoice page.';

export const smaller = (a: Money, b: Money) => (a.cmp(b) <= 0 ? a : b);
export const positive = (value: Money) => value.cmp(Money.zero()) > 0;

export type TxnView = ReturnType<typeof transactionView>;

/** Payments a person said are not this row, or has already matched to it. */
export const decidedPayments = (view: TxnView): Set<string> =>
  new Set(
    view.matches.flatMap((m) =>
      (m.status === 'REJECTED' || m.status === 'CONFIRMED') && m.payment
        ? [m.payment.id]
        : [],
    ),
  );

export const manualOption = (
  payment: OpenPayment,
  unmatched: Money,
): ManualOption => ({
  paymentId: payment.id,
  paymentNumber: payment.paymentNumber,
  vendorName: payment.vendorName,
  amount: smaller(unmatched, payment.unmatched).toString(),
  invoiceNumbers: payment.invoices.flatMap((i) => i.invoiceNumber ?? []),
});

/** Recorded payments of exactly this amount that the bank does not show yet. */
export function sameAmountPayments(
  view: TxnView,
  payments: OpenPayment[],
): OpenPayment[] {
  const unmatched = Money.parse(view.unmatchedAmount);
  const decided = decidedPayments(view);
  return payments.filter(
    (p) =>
      p.currency === view.currency &&
      p.unmatched.eq(unmatched) &&
      !decided.has(p.id),
  );
}

function matchedOf(view: TxnView): MatchedOption[] {
  return view.matches.flatMap((match) =>
    match.status === 'CONFIRMED' && match.payment
      ? [
          {
            matchId: match.id,
            paymentId: match.payment.id,
            paymentNumber: match.payment.paymentNumber,
            vendorName: match.payment.vendorName,
            amount: match.matchedAmount,
            invoiceNumbers: match.payment.invoices.flatMap(
              (i) => i.invoiceNumber ?? [],
            ),
          },
        ]
      : [],
  );
}

export function toCardRow(
  view: TxnView,
  payables: PayableOption[],
  payments: OpenPayment[],
  toleranceDays: number,
): TransactionCardRow {
  const unmatched = Money.parse(view.unmatchedAmount);
  const signed = Money.parse(view.signedAmount);
  const isCredit = view.creditForReview;
  const open = !isCredit && positive(unmatched);
  const suggestions = open ? suggestionsOf(view) : [];
  const row: TransactionCardRow = {
    transactionId: view.id,
    rowNumber: view.rowNumber,
    date: view.txnDate,
    description: view.description ?? '',
    reference: view.reference ?? '',
    amount: (isCredit ? signed : Money.zero().sub(signed)).toString(),
    unmatchedAmount: view.unmatchedAmount,
    currency: view.currency,
    reconState: view.reconState,
    isCredit,
    suggestions,
    invoiceOptions: [],
    allocateOptions: isCredit ? [] : allocations(view, payables, payments),
    manualOptions: [],
    matched: matchedOf(view),
    manualReason: isCredit ? CREDIT_REASON : null,
  };
  if (!open) return row;

  if (suggestions.length) {
    if (suggestions.some((s) => !s.canConfirm)) {
      row.manualReason = DUPLICATE_REASON;
    }
    return row;
  }
  const waiting = sameAmountPayments(view, payments);
  if (waiting.length > 0) {
    row.manualOptions = waiting
      .slice(0, MAX_OPTIONS)
      .map((payment) => manualOption(payment, unmatched));
    row.manualReason = PAYMENT_EXISTS_REASON;
    return row;
  }
  row.invoiceOptions = invoicesFor(view, unmatched, payables, toleranceDays);
  if (!row.invoiceOptions.length) row.manualReason = NO_INVOICE_REASON;
  return row;
}

/** The exact suggestion of each row that "confirm all exact matches" would confirm. */
export function exactPairs(rows: TransactionCardRow[]) {
  return rows.flatMap((row) => {
    const option = row.suggestions.find(
      (s) => s.canConfirm && s.matchClass === MatchClass.EXACT_MATCH,
    );
    return option ? [{ row, option }] : [];
  });
}

function suggestionsOf(view: TxnView): SuggestionOption[] {
  return view.matches.flatMap((match) => {
    if (match.status !== 'SUGGESTED' || !match.payment) return [];
    const reasons = match.reasons as unknown as {
      matched: boolean;
      detail: string;
    }[];
    return [
      {
        matchId: match.id,
        paymentId: match.payment.id,
        paymentNumber: match.payment.paymentNumber,
        vendorName: match.payment.vendorName,
        amount: match.matchedAmount,
        matchClass: match.matchClass,
        reasons: reasons.filter((r) => r.matched).map((r) => r.detail),
        canConfirm:
          match.matchedAmount !== null &&
          match.matchClass !== MatchClass.POSSIBLE_DUPLICATE_PAYMENT,
      },
    ];
  });
}

function invoicesFor(
  view: TxnView,
  unmatched: Money,
  payables: PayableOption[],
  toleranceDays: number,
): InvoiceOption[] {
  const txn = {
    id: view.id,
    date: view.txnDate,
    amount: unmatched,
    currency: view.currency,
    description: view.description ?? '',
    reference: view.reference ?? '',
  };
  return payables
    .filter((invoice) => invoice.currency === view.currency)
    .map((invoice) => {
      const candidate = scoreCandidate(
        txn,
        {
          id: invoice.id,
          date: invoice.dates[0] ?? NO_DATE,
          remaining: invoice.outstanding,
          currency: invoice.currency,
          references: [],
          invoiceNumbers: invoice.invoiceNumber ? [invoice.invoiceNumber] : [],
          vendorName: invoice.vendorName,
        },
        toleranceDays,
      );
      return { invoice, candidate, matchClass: classifyInvoice(candidate) };
    })
    .filter((entry) => entry.matchClass !== MatchClass.UNMATCHED)
    .sort(
      (a, b) =>
        b.candidate.score - a.candidate.score ||
        a.invoice.id.localeCompare(b.invoice.id),
    )
    .slice(0, MAX_OPTIONS)
    .map(({ invoice, matchClass }) => ({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      vendorId: invoice.vendorId,
      vendorName: invoice.vendorName,
      outstanding: invoice.outstanding.toString(),
      apply: smaller(unmatched, invoice.outstanding).toString(),
      matchClass,
    }));
}

function allocations(
  view: TxnView,
  payables: PayableOption[],
  payments: OpenPayment[],
): AllocateOption[] {
  const matched = new Set(
    view.matches
      .filter((m) => m.status === 'CONFIRMED')
      .map((m) => m.payment?.id),
  );
  return payments
    .filter((p) => matched.has(p.id) && positive(p.unallocated))
    .flatMap((payment) =>
      payables
        .filter(
          (invoice) =>
            invoice.vendorId === payment.vendorId &&
            invoice.currency === payment.currency,
        )
        .map((invoice) => ({
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          vendorName: invoice.vendorName,
          amount: smaller(payment.unallocated, invoice.outstanding).toString(),
        })),
    )
    .slice(0, MAX_OPTIONS);
}
