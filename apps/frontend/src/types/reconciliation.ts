/** Shapes of the reconciliation API (docs/09). Money is a decimal string. */
import type { MatchClass, MatchStatus, PaymentRecordStatus, TxnReconState } from './enums';

export const DATE_FORMATS = [
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD-MM-YYYY',
  'DD-MMM-YYYY',
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
export type SignMeaning = 'negative_is_debit' | 'positive_is_debit';

export type ColumnField =
  | 'date'
  | 'description'
  | 'reference'
  | 'externalTxnId'
  | 'debit'
  | 'credit'
  | 'amount'
  | 'currency';

export type ColumnMapping = Partial<Record<ColumnField, string>> & {
  dateFormat?: DateFormat | null;
  amountSignMeaning?: SignMeaning;
  defaultCurrency?: string;
};

export interface RowError {
  rowNumber: number;
  reason: string;
}

export interface StatementPreview {
  fileName: string;
  headers: string[];
  rowCount: number;
  suggestedMapping: ColumnMapping;
  sample: { rowNumber: number; cells: Record<string, string> }[];
  parsed: {
    rowNumber: number;
    txnDate: string;
    description: string;
    reference: string;
    signedAmount: string;
    currency: string;
  }[];
  validRows: number | null;
  errorCount: number | null;
  errors: RowError[];
  alreadyImportedStatementId: string | null;
}

export type StatementSource = 'CSV' | 'MANUAL';

export interface Statement {
  id: string;
  fileName: string;
  source: StatementSource;
  accountLabel: string | null;
  currency: string | null;
  rowCount: number;
  importedRows: number;
  skippedRows: number;
  importedAt: string;
}

export interface ImportedStatement extends Statement {
  skipped: RowError[];
}

export interface ReconSummary {
  transactions: number;
  outgoing: number;
  creditsForReview: number;
  byState: Record<TxnReconState, number>;
  byClass: Record<MatchClass, number>;
  byCategory: Record<FindingCode, number>;
  /** Money out per currency. */
  amounts: { currency: string; outgoing: string; matched: string; unmatched: string }[];
}

export interface ReconOverview extends ReconSummary {
  statements: number;
}

/** What a bank row is: one exception category, or a settled state. */
export const FINDING_CODES = [
  'EXACT',
  'LIKELY',
  'PARTIAL',
  'AMOUNT_MISMATCH',
  'DATE_MISMATCH',
  'MULTIPLE_CANDIDATES',
  'DUPLICATE',
  'UNMATCHED',
  'MISSING_INVOICE',
  'MATCHED',
  'MONEY_IN',
] as const;
export type FindingCode = (typeof FINDING_CODES)[number];

export interface Finding {
  code: FindingCode;
  title: string;
  reason: string;
  action: string;
  difference: string | null;
  dayGap: number | null;
}

export interface MatchedInvoice {
  id: string;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  totalAmount: string | null;
  allocatedAmount: string;
}

/** A payment a bank row could be matched to by hand. */
export interface Candidate {
  paymentId: string;
  paymentNumber: string;
  vendorName: string | null;
  paymentDate: string;
  reference: string | null;
  invoiceNumbers: string[];
  amount: string;
  unmatchedAmount: string;
  /** Bank open amount less payment open amount. */
  difference: string;
  matchable: string;
  dayGap: number;
  score: string;
  reasons: MatchReason[];
  rejected: boolean;
}

export interface StatementListItem extends Statement {
  lastRunAt: string | null;
  summary: ReconSummary;
}

export interface MatchReason {
  signal: string;
  matched: boolean;
  weight: number;
  /** Most this signal can earn; absent on notes and on matches stored before it was. */
  max?: number;
  detail: string;
}

export interface Match {
  id: string;
  status: MatchStatus;
  matchClass: MatchClass;
  score: string;
  reasons: MatchReason[];
  matchedAmount: string | null;
  notes: string | null;
  decidedAt: string | null;
  reversalReason: string | null;
  reversedAt: string | null;
  decidedBy?: { name: string } | null;
  reversedBy?: { name: string } | null;
  /** The payment no longer has the suggested amount open. */
  stale: boolean;
  payment: {
    id: string;
    paymentNumber: string;
    paymentDate: string;
    amount: string;
    unmatchedAmount: string;
    reference: string | null;
    vendorName: string | null;
    status: PaymentRecordStatus;
    invoices: MatchedInvoice[];
  } | null;
}

export interface BankTransaction {
  id: string;
  rowNumber: number;
  txnDate: string;
  description: string | null;
  reference: string | null;
  externalTxnId: string | null;
  debit: string | null;
  credit: string | null;
  signedAmount: string;
  currency: string;
  reconState: TxnReconState;
  matchedAmount: string;
  unmatchedAmount: string;
  creditForReview: boolean;
  matches: Match[];
  /** Sent by the statement page; absent in the reply to adding or editing a row. */
  finding?: Finding;
}

export interface StatementDetail extends Statement {
  importErrors: RowError[];
  lastRun: { id: string; runAt: string; runBy: { name: string } | null } | null;
  summary: ReconSummary;
  transactions: BankTransaction[];
}

/** A bank row typed in by hand (POST/PATCH /reconciliation/transactions). */
export interface ManualTransactionInput {
  txnDate: string;
  direction: 'DEBIT' | 'CREDIT';
  amount: string;
  currency: string;
  description?: string;
  reference?: string;
  externalTxnId?: string;
  allowDuplicate?: boolean;
}

export interface CreateManualTransactionInput extends ManualTransactionInput {
  accountLabel: string;
}

export interface AddedTransaction {
  statementId: string;
  transaction: BankTransaction;
}
