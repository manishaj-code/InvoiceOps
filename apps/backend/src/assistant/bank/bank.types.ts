// Bank transaction questions of the chat (Phase 14C): the search query, the parameters told to
// the interpreters and the cards. Money is a decimal string; the browser mirrors these in
// `types/assistant-chat.ts`.
import { z } from 'zod';
import { isPeriod } from '../kpi/period';
import { SEARCH_CURRENCIES } from '../search/search.types';

export const BANK_STATES = [
  'unmatched',
  'suggested',
  'partially_matched',
  'matched',
] as const;
export type BankState = (typeof BANK_STATES)[number];

export const BANK_DIRECTIONS = ['outgoing', 'incoming'] as const;
export type BankDirection = (typeof BANK_DIRECTIONS)[number];

export const BANK_PAGE_SIZE = 10;

const amount = z
  .string()
  .regex(/^\d{1,13}(\.\d{1,2})?$/)
  .optional();
const words = z.string().trim().min(1).max(100).optional();

export const bankSearchSchema = z
  .object({
    state: z.enum(BANK_STATES).optional(),
    direction: z.enum(BANK_DIRECTIONS).optional(),
    currency: z.enum(SEARCH_CURRENCIES).optional(),
    over: amount,
    under: amount,
    atLeast: amount,
    atMost: amount,
    period: z.string().refine(isPeriod).optional(),
    /** The whole bank reference, ignoring case. */
    reference: words,
    /** Words the description or the reference contains. */
    text: words,
    scope: z.literal('current_upload').optional(),
    page: z
      .string()
      .regex(/^[1-9]\d{0,3}$/)
      .optional(),
  })
  .strict();

export type BankSearchQuery = z.infer<typeof bankSearchSchema>;

export const BANK_SEARCH_PARAMS: Record<string, string> = {
  state: `matching state of the bank rows, one of: ${BANK_STATES.join(', ')}`,
  direction: `money out or in, one of: ${BANK_DIRECTIONS.join(', ')}`,
  currency: `one of: ${SEARCH_CURRENCIES.join(', ')}`,
  over: 'digits only: amounts strictly greater than this',
  under: 'digits only: amounts strictly less than this',
  atLeast: 'digits only: the smallest amount wanted',
  atMost: 'digits only: the largest amount wanted',
  period:
    'transaction date: this_month, last_month, this_year, YYYY-MM or YYYY',
  reference: 'the bank or payment reference the user named',
  text: 'a payee or words from the bank description',
  scope: 'current_upload only when the user means the statement of this chat',
  page: 'page number, only when the user asks for another page',
};

export interface BankRowView {
  transactionId: string;
  statementId: string;
  fileName: string;
  date: string;
  description: string;
  reference: string;
  /** Without its sign; `isCredit` says which way the money went. */
  amount: string;
  currency: string;
  isCredit: boolean;
  reconState: string;
  /** Payments confirmed against this row, with the invoices they were applied to. */
  matched: { paymentNumber: string; invoiceNumbers: string[] }[];
}

/** One page of bank rows, with what every matching row adds up to. */
export interface BankSearchCard {
  type: 'bank_search';
  scope: 'current_upload' | 'organization';
  title: string;
  query: BankSearchQuery;
  total: number;
  page: number;
  pageSize: number;
  filters: { label: string; value: string }[];
  /** Money out and money in are never netted, and currencies are never added together. */
  totals: {
    direction: BankDirection;
    currency: string;
    amount: string;
    count: number;
  }[];
  notes: string[];
  rows: BankRowView[];
}

export interface HistoryEntry {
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
}

export interface ReconHistoryCard {
  type: 'recon_history';
  scope: 'current_upload' | 'organization';
  total: number;
  /** The newest first; only these are listed. */
  entries: HistoryEntry[];
}
