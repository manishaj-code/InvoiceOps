// Shapes of the reconciliation cards. Money is a decimal string.
export const RECON_ACTIONS = [
  'run_matching',
  'confirm_match',
  'confirm_exact',
  'reject_match',
  'record_payment',
  'allocate',
  'manual_match',
  'unmatch',
] as const;
export type ReconAction = (typeof RECON_ACTIONS)[number];

export const isReconAction = (action: string): action is ReconAction =>
  (RECON_ACTIONS as readonly string[]).includes(action);

/** An existing payment the matching run paired with the bank row. */
export interface SuggestionOption {
  matchId: string;
  paymentId: string;
  paymentNumber: string;
  vendorName: string | null;
  amount: string | null;
  matchClass: string;
  reasons: string[];
  /** False for a possible duplicate: a person decides that in Reconciliation. */
  canConfirm: boolean;
}

/** An approved, unpaid invoice a new payment from this bank row could settle. */
export interface InvoiceOption {
  invoiceId: string;
  invoiceNumber: string | null;
  vendorId: string;
  vendorName: string | null;
  outstanding: string;
  /** What would be allocated: the smaller of the bank row and what is owed. */
  apply: string;
  matchClass: string;
}

/** Unallocated money of a matched payment that could go to an invoice. */
export interface AllocateOption {
  paymentId: string;
  paymentNumber: string;
  invoiceId: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  amount: string;
}

/** A recorded payment a person can match to the bank row by hand. */
export interface ManualOption {
  paymentId: string;
  paymentNumber: string;
  vendorName: string | null;
  /** What would be matched: the smaller of what each side has left. */
  amount: string;
  /** Invoices the payment is already applied to. */
  invoiceNumbers: string[];
}

/** A confirmed match of the row, which can be reversed. */
export interface MatchedOption {
  matchId: string;
  paymentId: string;
  paymentNumber: string;
  vendorName: string | null;
  amount: string | null;
  invoiceNumbers: string[];
}

export interface TransactionCardRow {
  transactionId: string;
  rowNumber: number | null;
  date: string;
  description: string;
  reference: string;
  amount: string;
  unmatchedAmount: string;
  currency: string;
  reconState: string;
  isCredit: boolean;
  suggestions: SuggestionOption[];
  invoiceOptions: InvoiceOption[];
  allocateOptions: AllocateOption[];
  manualOptions: ManualOption[];
  matched: MatchedOption[];
  /** Why a person has to handle it on the Reconciliation screen. */
  manualReason: string | null;
}

export interface StatementSummaryView {
  statementId: string;
  fileName: string;
  transactions: number;
  matched: number;
  partiallyMatched: number;
  suggested: number;
  unmatched: number;
  credits: number;
  /** Rows with an exact suggestion that can be confirmed together. */
  exactSuggestions: number;
}

export interface ReconConfirmationView {
  action: ReconAction;
  statementId: string;
  transactionId: string | null;
  title: string;
  details: { label: string; value: string }[];
  /** What confirming will do, in one sentence. */
  effect: string;
  warnings: string[];
  reasonRequired: boolean;
  token: string;
  /** ISO time after which the token is refused. */
  expiresAt: string;
}

/** One bank row beside one invoice. Money is a decimal string. */
export interface ComparisonCandidate {
  invoiceId: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  currency: string | null;
  totalAmount: string | null;
  /** Already applied to the invoice by earlier allocations. */
  allocatedAmount: string;
  outstanding: string | null;
  paymentStatus: string;
  approvalStatus: string;
  allocations: { paymentNumber: string; date: string; amount: string }[];
  /** What a new payment would apply; null when none can be recorded. */
  proposed: string | null;
  /** Bank unmatched less outstanding; null across currencies. */
  difference: string | null;
  checks: { label: string; matched: boolean; detail: string }[];
  matchClass: string;
  canRecord: boolean;
  blocked: string | null;
  manualOptions: ManualOption[];
  /** Unallocated money of a payment already matched to the row. */
  allocate: {
    paymentId: string;
    paymentNumber: string;
    amount: string;
  } | null;
}

/** One sum across several invoices, ready to confirm. */
export interface ComparisonSplit {
  action: 'record_payment' | 'allocate';
  invoiceIds: string[];
  paymentId: string | null;
  paymentNumber: string | null;
  lines: {
    invoiceNumber: string | null;
    outstanding: string;
    amount: string;
  }[];
  leftover: string;
}

export interface ComparisonCard {
  type: 'comparison';
  statementId: string;
  transaction: TransactionCardRow;
  candidates: ComparisonCandidate[];
  split: ComparisonSplit | null;
  notes: string[];
}
