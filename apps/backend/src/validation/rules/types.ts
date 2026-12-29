// Inputs and outputs of the deterministic validation rules (docs/13). Every
// amount is a plain decimal string; null means "not on the document".

export type RuleSeverity = 'ERROR' | 'WARNING' | 'INFO';
export type RuleStatus = 'PASSED' | 'FAILED' | 'SKIPPED';

export interface RuleResult {
  code: string;
  severity: RuleSeverity;
  status: RuleStatus;
  message: string;
  fieldKey?: string;
  expected?: string;
  actual?: string;
}

export interface FieldInput {
  fieldKey: string;
  currentValue: string | null;
  rawText: string | null;
  confidence: string | null;
  /** Typed or confirmed by a person (or seeded), so no provider score applies. */
  manual: boolean;
  reviewRequired: boolean;
  /** A person confirmed the reading as it stands ("Mark as reviewed"): R001 no longer asks. */
  reviewed?: boolean;
  /** Exact text copied from a PDF text layer: it has no recognition confidence by nature. */
  exactText?: boolean;
}

export interface LineInput {
  lineNo: number;
  quantity: string | null;
  unitPrice: string | null;
  discount: string | null;
  lineTotal: string | null;
}

export interface TaxInput {
  /** CGST | SGST | IGST | VAT | OTHER */
  kind: string;
  rate: string | null;
  amount: string | null;
}

export interface ValidationSettings {
  moneyScale: number;
  roundingTolerance: string;
  confidenceLow: number;
  taxRegime: string;
  requireLineItems: boolean;
}

export interface ValidationInput {
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  currency: string | null;
  subtotal: string | null;
  discount: string | null;
  taxableAmount: string | null;
  taxTotal: string | null;
  shipping: string | null;
  totalAmount: string | null;
  amountPaid: string | null;
  balanceDue: string | null;
  hasVendor: boolean;
  vendorCurrency: string | null;
  fields: FieldInput[];
  lines: LineInput[];
  taxes: TaxInput[];
  settings: ValidationSettings;
}

export type Rule = (input: ValidationInput) => RuleResult[];

/** Fields an invoice needs before it can be approved (contracts §8). */
export const MANDATORY_FIELD_KEYS = [
  'invoice.number',
  'invoice.date',
  'vendor.name',
  'invoice.currency',
  'amount.total',
] as const;
