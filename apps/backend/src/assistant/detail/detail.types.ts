// The invoice detail card. The browser mirrors these in `types/assistant-chat.ts`.
// Money is a decimal string; a null section is one the caller's role may not see.
import type { AssistantInvoice } from '../assistant.types';
import type { DuplicateComparison } from '../chat/cards';
import type { Aspect } from './aspects';

export interface DetailApproval {
  action: string;
  by: string | null;
  comment: string | null;
  at: string;
}

export interface DetailPayments {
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
}

export interface DetailMatch {
  matchId: string;
  status: string;
  matchClass: string;
  paymentNumber: string;
  transactionDate: string;
  description: string | null;
  reference: string | null;
  /** The bank row's amount, without its sign. */
  transactionAmount: string;
  matchedAmount: string | null;
  currency: string;
}

/** A bank row that quotes the invoice number but is matched to no payment of it. */
export interface DetailMention {
  transactionId: string;
  transactionDate: string;
  description: string | null;
  reference: string | null;
  amount: string;
  currency: string;
  reconState: string;
}

export interface DetailRecords {
  approvals: DetailApproval[];
  duplicates: DuplicateComparison['matches'];
  payments: DetailPayments | null;
  matches: DetailMatch[] | null;
  mentions: DetailMention[] | null;
}

export interface InvoiceDetailCard extends DetailRecords {
  type: 'invoice_detail';
  scope: 'current_upload' | 'organization';
  aspect: Aspect;
  /** One sentence answering the question, built from the records below. */
  answer: string;
  invoice: AssistantInvoice;
}
