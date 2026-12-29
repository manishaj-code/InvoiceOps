/** Shapes of the validation, duplicate and correction routes (docs/09). */
import type { DuplicateDecision, DuplicateKind, ValidationStatus } from './enums';
import type { InvoiceSummary } from './invoices';

export interface RuleResult {
  code: string;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  status: 'PASSED' | 'FAILED' | 'SKIPPED';
  message: string;
  fieldKey?: string;
  expected?: string;
  actual?: string;
}

export interface Validation {
  latest: {
    id: string;
    status: ValidationStatus;
    results: RuleResult[];
    runAt: string;
  } | null;
  history: {
    id: string;
    status: ValidationStatus;
    runAt: string;
    failed: number;
  }[];
}

export interface DuplicateMatch {
  id: string;
  kind: DuplicateKind;
  /** 0–1 as a decimal string. */
  score: string;
  reasons: { signal: string; detail: string; weight: number }[];
  decision: DuplicateDecision;
  isNewer: boolean;
  matched: InvoiceSummary;
}

export type Decision = Exclude<DuplicateDecision, 'PENDING'>;

export interface LineInput {
  id?: string;
  description: string | null;
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  discount: string | null;
  taxRate: string | null;
  taxAmount: string | null;
  lineTotal: string | null;
}

export interface CorrectionRequest {
  version: number;
  fields?: { fieldKey: string; value: string | null; reason?: string }[];
  lineItems?: LineInput[];
}

/** `POST /invoices/:id/fields/review`. Without `fieldKeys`, every flagged field is confirmed. */
export interface ReviewFieldsRequest {
  version: number;
  fieldKeys?: string[];
}

export interface ReviewFieldsResult {
  invoiceId: string;
  reviewedFieldKeys: string[];
  /** False when the review was saved but validation could not be run again. */
  checksRefreshed: boolean;
}

export interface CorrectionResult {
  changedFields: string[];
  lineItemsChanged: boolean;
  /** False when the change was saved but validation could not be run again. */
  checksRefreshed: boolean;
}
