/** Responses of the Reconciliation Investigator (docs/35). */
export interface ProposalLine {
  invoiceId: string;
  invoiceNumber: string | null;
  outstanding: string;
  pay: string;
  deduction: string;
  remaining: string;
}

export interface Proposal {
  id: string;
  kind: 'MATCH_PAYMENT' | 'PAY_INVOICES' | 'PART_PAYMENT';
  summary: string;
  vendorName: string | null;
  paymentNumber: string | null;
  amount: string;
  currency: string;
  lines: ProposalLine[];
  deductionRule: string | null;
  deductionTotal: string;
}

export interface TraceStep {
  code: string;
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

export interface InvestigationResult {
  rows: Investigation[];
  totalRows: number;
  truncated: boolean;
  deductionRules: string[];
}

export interface ConfirmExplanation {
  transactionId: string;
  proposalId: string;
  key: string;
}
