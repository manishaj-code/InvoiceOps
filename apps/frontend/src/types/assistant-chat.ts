/** Mirrors the AI Assistant chat API (docs/plan/00-conventions-and-contracts.md section 15). */

import type {
  AssistantAction,
  AssistantInvoice,
  DetailField,
  DetailLine,
  InvoiceRow,
  MatchClass,
} from "./assistant";
import type {
  BankSearchCard,
  BankSearchQuery,
  ReconHistoryCard,
} from "./assistant-bank";

export type * from "./assistant-bank";
export type { DetailField, DetailLine } from "./assistant";

export interface DetailInvoice extends AssistantInvoice {
  subtotal: string | null;
  taxTotal: string | null;
  fields: DetailField[];
  lines: DetailLine[];
}

/** Everything about one invoice; a null section is one the role may not see. */
export interface InvoiceDetailCard {
  type: "invoice_detail";
  scope: "current_upload" | "organization";
  aspect: string;
  answer: string;
  invoice: DetailInvoice;
  approvals: {
    action: string;
    by: string | null;
    comment: string | null;
    at: string;
  }[];
  duplicates: DuplicateComparison["matches"];
  payments: {
    outstanding: string | null;
    allocated: string;
    adjusted: string;
    allocations: {
      paymentNumber: string;
      paymentDate: string;
      reference: string | null;
      amount: string;
      reversed: boolean;
    }[];
    adjustments: { amount: string; reason: string; createdAt: string }[];
  } | null;
  matches:
    | {
        matchId: string;
        status: string;
        matchClass: MatchClass;
        paymentNumber: string;
        transactionDate: string;
        description: string | null;
        reference: string | null;
        transactionAmount: string;
        matchedAmount: string | null;
        currency: string;
      }[]
    | null;
  /** Bank rows that quote the invoice number but are matched to no payment of it. */
  mentions:
    | {
        transactionId: string;
        transactionDate: string;
        description: string | null;
        reference: string | null;
        amount: string;
        currency: string;
        reconState: string;
      }[]
    | null;
}

export type DataScope = "current_upload" | "organization" | "none";
export type Reader = "rules" | "bedrock" | "groq";

/** An invoice search; the server checks it again when it is sent back for another page. */
export type InvoiceSearchQuery = Record<string, string>;

export interface InvoiceSearch {
  query: InvoiceSearchQuery;
  total: number;
  page: number;
  pageSize: number;
  filters: { label: string; value: string }[];
  totals: { currency: string; amount: string; count: number }[];
  notes: string[];
}

export interface UploadStatusRow {
  invoiceId: string;
  fileName: string;
  displayStatus: string;
  finished: boolean;
  /** A message written for users; set only when extraction failed. */
  error: string | null;
  invoiceNumber: string | null;
  vendorName: string | null;
  currency: string | null;
  totalAmount: string | null;
  issueCount: number;
}

export interface DuplicateComparison {
  subject: InvoiceRow & { invoiceDate: string | null };
  matches: {
    kind: string;
    decision: string;
    reasons: string[];
    matched: {
      invoiceId: string;
      invoiceNumber: string | null;
      vendorName: string | null;
      currency: string | null;
      totalAmount: string | null;
      invoiceDate: string | null;
    };
  }[];
}

/** What confirming would do; `token` is what the server signed for it. */
export interface Confirmation {
  action: AssistantAction;
  invoiceId: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  fileName: string;
  currency: string | null;
  totalAmount: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  effect: string;
  warnings: string[];
  token: string;
  expiresAt: string;
}

export interface ActionOutcome {
  action: AssistantAction;
  invoiceId: string;
  alreadyDone: boolean;
  message: string;
}

export type ReconAction =
  | "run_matching"
  | "confirm_match"
  | "confirm_exact"
  | "reject_match"
  | "record_payment"
  | "allocate"
  | "manual_match"
  | "unmatch";

export interface SuggestionOption {
  matchId: string;
  paymentId: string;
  paymentNumber: string;
  vendorName: string | null;
  amount: string | null;
  matchClass: MatchClass;
  reasons: string[];
  canConfirm: boolean;
}

export interface InvoiceOption {
  invoiceId: string;
  invoiceNumber: string | null;
  vendorId: string;
  vendorName: string | null;
  outstanding: string;
  apply: string;
  matchClass: MatchClass;
}

export interface AllocateOption {
  paymentId: string;
  paymentNumber: string;
  invoiceId: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  amount: string;
}

/** A recorded payment that can be matched to the bank row by hand. */
export interface ManualOption {
  paymentId: string;
  paymentNumber: string;
  vendorName: string | null;
  amount: string;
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

export interface TransactionRow {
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
  manualReason: string | null;
}

export interface StatementSummary {
  statementId: string;
  fileName: string;
  transactions: number;
  matched: number;
  partiallyMatched: number;
  suggested: number;
  unmatched: number;
  credits: number;
  exactSuggestions: number;
}

/** The records a reconciliation action is about. */
export interface ReconTarget {
  action: ReconAction;
  statementId: string;
  transactionId?: string;
  matchId?: string;
  paymentId?: string;
  invoiceId?: string;
  /** A split across several invoices, in order. */
  invoiceIds?: string[];
}

/** One bank row beside one invoice. */
export interface ComparisonCandidate {
  invoiceId: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  currency: string | null;
  totalAmount: string | null;
  allocatedAmount: string;
  outstanding: string | null;
  paymentStatus: string;
  approvalStatus: string;
  allocations: { paymentNumber: string; date: string; amount: string }[];
  proposed: string | null;
  difference: string | null;
  checks: { label: string; matched: boolean; detail: string }[];
  matchClass: MatchClass;
  canRecord: boolean;
  blocked: string | null;
  manualOptions: ManualOption[];
  allocate: {
    paymentId: string;
    paymentNumber: string;
    amount: string;
  } | null;
}

export interface ComparisonSplit {
  action: "record_payment" | "allocate";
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
  type: "comparison";
  statementId: string;
  transaction: TransactionRow;
  candidates: ComparisonCandidate[];
  split: ComparisonSplit | null;
  notes: string[];
}

export interface ReconConfirmation {
  action: ReconAction;
  statementId: string;
  transactionId: string | null;
  title: string;
  details: { label: string; value: string }[];
  effect: string;
  warnings: string[];
  reasonRequired: boolean;
  token: string;
  expiresAt: string;
}

export type KpiSource =
  "reconciliation" | "report_outstanding" | "vendors" | "invoices" | "payments";

/** The figure answered last; sent back so "and last month?" can be understood. */
export interface KpiQuery {
  intent: string;
  period?: string;
  compareTo?: string;
  measure?: "expenses" | "paid";
  vendor?: string;
  currency?: string;
  scope?: "current_upload";
  detail?: "summary" | "records";
}

/** One invoice, payment or bank row behind a figure. */
export interface KpiRecord {
  kind: "invoice" | "payment" | "transaction";
  id: string;
  invoiceId: string | null;
  statementId: string | null;
  title: string;
  subtitle: string | null;
  date: string | null;
  dateLabel: "due" | "dated" | "paid" | "on";
  currency: string | null;
  amount: string | null;
}

export interface KpiCard {
  type: "kpi";
  query: KpiQuery;
  title: string;
  scope: "current_upload" | "organization";
  periodLabel: string;
  filters: { label: string; value: string }[];
  definition: string;
  notes: string[];
  /** A real zero is `available`; the others say why there is no figure. */
  availability: "available" | "no_records" | "unavailable";
  message: string | null;
  figures: {
    label: string;
    currency: string | null;
    amount: string | null;
    count: number | null;
    unit: "invoice" | "payment" | "transaction";
  }[];
  changes: { currency: string; difference: string; percent: string | null }[];
  rate: {
    numerator: number;
    denominator: number;
    percent: string | null;
  } | null;
  records: KpiRecord[];
  moreRecords: number;
  source: KpiSource;
  statementId: string | null;
  asOf: string;
}

export type ChatCard =
  | KpiCard
  | InvoiceDetailCard
  | BankSearchCard
  | ReconHistoryCard
  | ComparisonCard
  | ({ type: "statement"; scope: DataScope } & StatementSummary)
  | {
      type: "transactions";
      scope: DataScope;
      statementId: string;
      total: number;
      transactions: TransactionRow[];
    }
  | ({ type: "recon_confirmation" } & ReconConfirmation)
  | {
      type: "invoices";
      scope: DataScope;
      title: string;
      invoices: InvoiceRow[];
      /** Set for search results. */
      search?: InvoiceSearch;
    }
  | { type: "duplicates"; scope: DataScope; comparisons: DuplicateComparison[] }
  | ({ type: "confirmation" } & Confirmation)
  | {
      type: "text";
      text: string;
      tone: "info" | "warning";
      /** Records the text is about, as routes of the application. */
      links?: { label: string; to: string }[];
    }
  | { type: "help"; title: string; questions: string[] }
  | {
      type: "definition";
      term: string;
      title: string;
      definition: string;
      notes: string[];
    }
  | {
      type: "upload_status";
      scope: DataScope;
      allFinished: boolean;
      invoices: UploadStatusRow[];
      statement: {
        fileName: string;
        importedRows: number;
        skippedRows: number;
      } | null;
      reconciliation: {
        available: boolean;
        message: string | null;
        debitCount: number;
        unassignedDebitCount: number;
      };
    }
  | { type: "download"; ready: boolean; message: string }
  | { type: "clarification"; question: string; choices: string[] };

export interface ChatReply {
  cards: ChatCard[];
  /** The intent that ran; null when the question was not understood or needs clarifying. */
  intent: string | null;
  interpreter: { kind: Reader; notice: string | null };
}

export interface Suggestions {
  questions: string[];
  /** How questions are read right now: the language model (AWS on) or built-in rules (AWS off). */
  interpreter: Reader;
}

export interface ChatTurnPayload {
  role: "user" | "assistant";
  text: string;
}

export interface ChatRequest {
  message: string;
  context: {
    invoiceIds?: string[];
    statementId?: string;
    history: ChatTurnPayload[];
    kpi?: KpiQuery;
    /** The invoices the last answer named, for "it" and "this invoice". */
    selectedInvoiceIds?: string[];
    search?: InvoiceSearchQuery;
    /** The bank rows the last answer showed, for "that payment". */
    selectedTransactionIds?: string[];
    bankSearch?: BankSearchQuery;
  };
}

/** One question you asked and the cards the assistant answered with, as kept by the server. */
export interface HistoryEntry {
  id: string;
  question: string;
  cards: ChatCard[];
  interpreter: Reader | null;
  /** ISO-8601 time the question was answered. */
  createdAt: string;
}

export interface HistoryPage {
  entries: HistoryEntry[];
  /** Pass as `before` for the next, older page; null when there is no more. */
  nextBefore: string | null;
}
