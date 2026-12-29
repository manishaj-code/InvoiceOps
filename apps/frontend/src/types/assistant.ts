/** Mirrors the AI Assistant API (docs/plan/00-conventions-and-contracts.md section 15). */
import type { UploadResult } from './invoices';

export type MatchClass =
  | 'EXACT_MATCH'
  | 'PROBABLE_MATCH'
  | 'PARTIAL_MATCH'
  | 'AMOUNT_MISMATCH'
  | 'UNMATCHED'
  | 'POSSIBLE_DUPLICATE_PAYMENT';

export type StatementOutcome =
  | {
      status: 'IMPORTED' | 'ALREADY_IMPORTED';
      statementId: string;
      fileName: string;
    }
  | {
      status: 'NEEDS_MAPPING' | 'REJECTED';
      statementId: null;
      fileName: string;
      code: string;
      message: string;
    }
  | { status: 'NOT_PROVIDED'; statementId: null; message: string };

export interface AssistantRunResult {
  invoices: UploadResult[];
  invoiceIds: string[];
  statement: StatementOutcome;
}

export interface AssistantProposal {
  matchClass: MatchClass;
  bankTransactionId: string | null;
  score: number | null;
  ambiguous: boolean;
  note: string;
  /** A person already confirmed this match; it is not a proposal. */
  confirmed?: true;
}

export interface AssistantIssue {
  code: string;
  severity: string;
  message: string;
}

export type AssistantAction = 'submit' | 'approve';

export interface Eligibility {
  allowed: boolean;
  code: string | null;
  reason: string | null;
}

export interface InvoiceWorkflow {
  approvalStatus: string;
  reviewStatus: string;
  reviewReasons: string[];
  openDuplicates: number;
  submit: Eligibility;
  approve: Eligibility;
}

/** What an invoice card shows, in the results area and in the chat. */
export interface InvoiceRow {
  invoiceId: string;
  fileName: string;
  displayStatus: string;
  finished: boolean;
  error: string | null;
  invoiceNumber: string | null;
  vendorName: string | null;
  currency: string | null;
  totalAmount: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  paymentStatus: string;
  workflow: InvoiceWorkflow;
}

export interface DetailField {
  fieldKey: string;
  value: string | null;
  rawText: string | null;
  /** Provider score 0-100; null when the value has none. */
  confidence: string | null;
  reviewRequired: boolean;
  source: string;
  page: number | null;
}

export interface DetailLine {
  lineNo: number;
  description: string | null;
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  lineTotal: string | null;
  reviewRequired: boolean;
}

export interface AssistantInvoice extends InvoiceRow {
  validationStatus: string | null;
  issues: AssistantIssue[];
  fields: DetailField[];
  lines: DetailLine[];
  proposal: AssistantProposal | null;
}

export interface AssistantDebit {
  id: string;
  date: string;
  description: string;
  amount: string;
  currency: string;
}

export interface AssistantResults {
  allFinished: boolean;
  invoices: AssistantInvoice[];
  reconciliation: {
    available: boolean;
    message: string | null;
    statement: { id: string; fileName: string } | null;
    debitCount: number;
    unassignedDebitCount: number;
    debits: AssistantDebit[];
  };
}

/** What a run accepts (GET /assistant/limits). */
export interface AssistantLimits {
  maxInvoices: number;
  /** All uploads of one chat together. */
  maxChatInvoices: number;
  maxInvoiceMb: number;
  maxStatementMb: number;
}
