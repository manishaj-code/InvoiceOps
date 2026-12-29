// The invoice search of the chat. Every parameter is short text, like all intent parameters,
// and the same schema checks what an interpreter chose and what the browser echoes back.
import { z } from 'zod';
import { isPeriod } from '../kpi/period';

export const SEARCH_STATUSES = [
  'pending_approval',
  'approved',
  'rejected',
  'needs_review',
  'failed',
  'processing',
] as const;
export type SearchStatus = (typeof SEARCH_STATUSES)[number];

export const SEARCH_PAYMENTS = [
  'paid',
  'partially_paid',
  'outstanding',
  'overdue',
] as const;
export type SearchPayment = (typeof SEARCH_PAYMENTS)[number];

export const SEARCH_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'] as const;
export const DATE_FIELDS = ['invoice', 'uploaded', 'due'] as const;
export type DateField = (typeof DATE_FIELDS)[number];

export const SEARCH_PAGE_SIZE = 10;

const amount = z
  .string()
  .regex(/^\d{1,13}(\.\d{1,2})?$/)
  .optional();

export const searchSchema = z
  .object({
    status: z.enum(SEARCH_STATUSES).optional(),
    payment: z.enum(SEARCH_PAYMENTS).optional(),
    vendor: z.string().trim().min(1).max(100).optional(),
    currency: z.enum(SEARCH_CURRENCIES).optional(),
    over: amount,
    under: amount,
    atLeast: amount,
    atMost: amount,
    period: z.string().refine(isPeriod).optional(),
    dateField: z.enum(DATE_FIELDS).optional(),
    scope: z.literal('current_upload').optional(),
    page: z
      .string()
      .regex(/^[1-9]\d{0,3}$/)
      .optional(),
  })
  .strict();

export type InvoiceSearchQuery = z.infer<typeof searchSchema>;

/** Told to the language model, which only chooses; the backend checks every value again. */
export const SEARCH_PARAMS: Record<string, string> = {
  status: `invoice state, one of: ${SEARCH_STATUSES.join(', ')}`,
  payment: `payment state, one of: ${SEARCH_PAYMENTS.join(', ')}`,
  vendor: 'the vendor name the user named',
  currency: `one of: ${SEARCH_CURRENCIES.join(', ')}`,
  over: 'digits only: amounts strictly greater than this',
  under: 'digits only: amounts strictly less than this',
  atLeast: 'digits only: the smallest amount wanted',
  atMost: 'digits only: the largest amount wanted',
  period: 'this_month, last_month, this_year, last_year, YYYY-MM or YYYY',
  dateField: `which date the period means, one of: ${DATE_FIELDS.join(', ')}`,
  scope: 'current_upload only when the user means just the files of this chat',
  page: 'page number, only when the user asks for another page',
};
