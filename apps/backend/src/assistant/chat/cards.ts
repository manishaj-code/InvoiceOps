// Result cards of the chat. The browser mirrors these in `types/assistant-chat.ts`.
import type { PaymentStatus } from '@prisma/client';
import type { DisplayStatus } from '../../invoices/display-status';
import type { InvoiceSearchQuery } from '../search/search.types';
import type { ConfirmationView } from '../actions/assistant-actions.service';
import type { KpiCard } from '../kpi/kpi.types';
import type { BankSearchCard, ReconHistoryCard } from '../bank/bank.types';
import type { InvoiceDetailCard } from '../detail/detail.types';
import type { InvoiceWorkflow } from '../workflow/invoice-workflow';
import type {
  ComparisonCard,
  ReconConfirmationView,
  StatementSummaryView,
  TransactionCardRow,
} from '../recon/recon.types';

export type DataScope = 'current_upload' | 'organization' | 'none';

export interface UploadStatusRow {
  invoiceId: string;
  fileName: string;
  displayStatus: DisplayStatus;
  finished: boolean;
  /** A message written for users; set only when extraction failed. */
  error: string | null;
  invoiceNumber: string | null;
  vendorName: string | null;
  currency: string | null;
  totalAmount: string | null;
  issueCount: number;
}

/** One invoice as a card shows it, with what the caller may do with it. */
export interface InvoiceCardRow {
  invoiceId: string;
  fileName: string;
  displayStatus: DisplayStatus;
  finished: boolean;
  error: string | null;
  invoiceNumber: string | null;
  vendorName: string | null;
  currency: string | null;
  totalAmount: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  paymentStatus: PaymentStatus;
  workflow: InvoiceWorkflow;
}

/** What a list of search results was narrowed by, and what everything that matched adds up to. */
export interface InvoiceSearch {
  query: InvoiceSearchQuery;
  total: number;
  page: number;
  pageSize: number;
  filters: { label: string; value: string }[];
  totals: { currency: string; amount: string; count: number }[];
  notes: string[];
}

export interface DuplicateComparison {
  subject: InvoiceCardRow & { invoiceDate: string | null };
  matches: {
    kind: string;
    decision: string;
    /** Why the two look alike, in words. */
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

export type ChatCard =
  | KpiCard
  | InvoiceDetailCard
  | BankSearchCard
  | ReconHistoryCard
  | ComparisonCard
  | {
      type: 'invoices';
      scope: DataScope;
      title: string;
      invoices: InvoiceCardRow[];
      /** Set for search results. */
      search?: InvoiceSearch;
    }
  | {
      type: 'duplicates';
      scope: DataScope;
      comparisons: DuplicateComparison[];
    }
  | ({ type: 'confirmation' } & ConfirmationView)
  | ({ type: 'statement'; scope: DataScope } & StatementSummaryView)
  | {
      type: 'transactions';
      scope: DataScope;
      statementId: string;
      /** Rows that are not fully matched; only the first ones are listed. */
      total: number;
      transactions: TransactionCardRow[];
    }
  | ({ type: 'recon_confirmation' } & ReconConfirmationView)
  | {
      type: 'text';
      text: string;
      tone: 'info' | 'warning';
      /** Records the text is about, as routes of the application. */
      links?: { label: string; to: string }[];
    }
  | { type: 'help'; title: string; questions: string[] }
  | {
      type: 'definition';
      term: string;
      title: string;
      definition: string;
      notes: string[];
    }
  | {
      type: 'upload_status';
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
  | {
      type: 'download';
      /** False while extraction is still running; the file would be incomplete. */
      ready: boolean;
      message: string;
    }
  | { type: 'clarification'; question: string; choices: string[] };
