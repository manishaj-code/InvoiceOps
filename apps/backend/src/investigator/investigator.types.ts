import type { Money } from '../common/money/money';
import type { MatchPayment, MatchTxn } from '../reconciliation/matching/score';
import type { DeductionRule } from './rules';

/** An approved invoice that still has something to pay. */
export interface OpenInvoice {
  id: string;
  number: string | null;
  vendorId: string;
  vendorName: string;
  currency: string;
  total: Money;
  /** Taxable value, else subtotal; null when the document showed neither. */
  beforeTax: Money | null;
  outstanding: Money;
  /** ISO date. */
  invoiceDate: string | null;
}

/** A bank match already confirmed for the same amount. */
export interface EarlierPayment {
  paymentNumber: string;
  vendorId: string | null;
  vendorName: string | null;
  amount: Money;
  currency: string;
  /** ISO date of the bank row it was matched to. */
  bankDate: string;
}

export interface SearchLimits {
  maxInvoices: number;
  maxVendorInvoices: number;
  timeLimitMs: number;
}

export interface InvestigationInput {
  txn: MatchTxn;
  invoices: OpenInvoice[];
  payments: MatchPayment[];
  rejectedPaymentIds: ReadonlySet<string>;
  earlier: EarlierPayment[];
  rules: readonly DeductionRule[];
  limits: SearchLimits;
  toleranceDays: number;
  now?: () => number;
}

export interface ProposalLine {
  invoiceId: string;
  invoiceNumber: string | null;
  outstanding: string;
  /** Allocated from the bank money. */
  pay: string;
  /** Booked as an adjustment. */
  deduction: string;
  /** Still owed after confirming. */
  remaining: string;
}

export interface Proposal {
  /** Fingerprint of everything shown: confirm accepts only a current one. */
  id: string;
  kind: 'MATCH_PAYMENT' | 'PAY_INVOICES' | 'PART_PAYMENT';
  summary: string;
  vendorId: string | null;
  vendorName: string | null;
  paymentId: string | null;
  paymentNumber: string | null;
  amount: string;
  currency: string;
  lines: ProposalLine[];
  deductionRule: string | null;
  deductionTotal: string;
}

export interface TraceStep {
  code:
    | 'PAYMENT'
    | 'INVOICE_NUMBERS'
    | 'VENDOR'
    | 'SINGLE_INVOICE'
    | 'COMBINED'
    | 'DEDUCTION'
    | 'PART_PAYMENT'
    | 'LIMIT';
  outcome: 'FOUND' | 'NOT_FOUND' | 'LIMIT';
  label: string;
  detail: string;
}

export interface Investigation {
  transactionId: string;
  txnDate: string;
  description: string;
  reference: string;
  amount: string;
  currency: string;
  status: 'EXPLAINED' | 'AMBIGUOUS' | 'NOT_EXPLAINED';
  proposals: Proposal[];
  trace: TraceStep[];
  warnings: string[];
}
