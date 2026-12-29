// Response contracts of the AI Assistant (docs/plan/phase-11-ai-assistant.md).
// Money is a decimal string, dates are ISO, null means "not on the document".
import type { MatchClass, PaymentStatus } from '@prisma/client';
import type { DisplayStatus } from '../invoices/display-status';
import type { MatchReason } from '../reconciliation/matching/score';
import type { RuleResult } from '../validation/rules/types';
import type { UploadResult } from '../invoices/upload/upload-result';
import type { InvoiceWorkflow } from './workflow/invoice-workflow';

export const STATEMENT_MISSING_MESSAGE =
  'Bank statement file missing, so you need to do reconciliation manually at your end.';

export interface AssistantField {
  fieldKey: string;
  value: string | null;
  rawText: string | null;
  /** Provider score 0-100; null when the value has none (typed, PDF text). */
  confidence: string | null;
  reviewRequired: boolean;
  source: string;
  page: number | null;
}

export interface AssistantLine {
  lineNo: number;
  description: string | null;
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  discount: string | null;
  taxRate: string | null;
  taxAmount: string | null;
  lineTotal: string | null;
  reviewRequired: boolean;
}

export interface AssistantProposal {
  matchClass: MatchClass;
  bankTransactionId: string | null;
  score: number | null;
  ambiguous: boolean;
  note: string;
  reasons: MatchReason[];
  /** A person already confirmed this match; it is not a proposal. */
  confirmed?: true;
}

export interface AssistantInvoice {
  invoiceId: string;
  fileName: string;
  displayStatus: DisplayStatus;
  /** True once extraction has either succeeded or failed for good. */
  finished: boolean;
  /** A message written for users; set only when extraction failed. */
  error: string | null;
  invoiceNumber: string | null;
  vendorName: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  currency: string | null;
  subtotal: string | null;
  taxTotal: string | null;
  totalAmount: string | null;
  paymentStatus: PaymentStatus;
  validationStatus: string | null;
  issues: RuleResult[];
  fields: AssistantField[];
  lines: AssistantLine[];
  proposal: AssistantProposal | null;
  /** Why it needs a person, and what the caller may do with it now. */
  workflow: InvoiceWorkflow;
}

export interface AssistantDebit {
  id: string;
  date: string;
  description: string;
  reference: string;
  amount: string;
  currency: string;
  reconState: string;
  /** Invoice the proposal pairs this debit with, if any. */
  proposedInvoiceId: string | null;
}

export interface AssistantReconciliation {
  /** False when no statement was given or no extracted invoice can be compared. */
  available: boolean;
  message: string | null;
  statement: {
    id: string;
    fileName: string;
    importedRows: number;
    skippedRows: number;
  } | null;
  /** Outgoing rows in the statement that could be compared. */
  debitCount: number;
  /** Debits no invoice was proposed for. */
  unassignedDebitCount: number;
  /** Proposed debits; every debit when the full list was asked for (export). */
  debits: AssistantDebit[];
}

export interface AssistantResults {
  /** Every invoice has finished extraction (succeeded or failed). */
  allFinished: boolean;
  invoices: AssistantInvoice[];
  reconciliation: AssistantReconciliation;
}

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
  /** Invoice ids to poll; rejected files have none. */
  invoiceIds: string[];
  statement: StatementOutcome;
}
