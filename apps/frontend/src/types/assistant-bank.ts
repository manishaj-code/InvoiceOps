/** Bank row cards of the chat (contracts section 15g). */

/** Query of a bank row search; the server checks it again when it is sent back. */
export type BankSearchQuery = Record<string, string>;

export interface BankRow {
  transactionId: string;
  statementId: string;
  fileName: string;
  date: string;
  description: string;
  reference: string;
  amount: string;
  currency: string;
  isCredit: boolean;
  reconState: string;
  matched: { paymentNumber: string; invoiceNumbers: string[] }[];
}

export interface BankSearchCard {
  type: 'bank_search';
  scope: 'current_upload' | 'organization';
  title: string;
  query: BankSearchQuery;
  total: number;
  page: number;
  pageSize: number;
  filters: { label: string; value: string }[];
  totals: {
    direction: 'outgoing' | 'incoming';
    currency: string;
    amount: string;
    count: number;
  }[];
  notes: string[];
  rows: BankRow[];
}

export interface ReconHistoryCard {
  type: 'recon_history';
  scope: 'current_upload' | 'organization';
  total: number;
  entries: {
    matchId: string;
    transactionId: string;
    status: string;
    transactionDate: string;
    description: string;
    amount: string;
    currency: string;
    paymentNumber: string | null;
    decidedBy: string | null;
    decidedAt: string | null;
    reversedBy: string | null;
    reversedAt: string | null;
    reversalReason: string | null;
  }[];
}
