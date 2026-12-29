/**
 * The list's search, filters, sort and page live in the URL, so a view can be
 * reloaded, shared and returned to. Anything invalid in the URL is ignored.
 */
import { z } from 'zod';
import type { DisplayStatus } from '@/types/dashboard';
import {
  APPROVAL_STATUS_VALUES,
  PAYMENT_STATUS_VALUES,
  PROCESSING_STATUS_VALUES,
  REVIEW_STATUS_VALUES,
} from '@/types/enums';
import { compareAmounts } from '@/utils/money';

export const DISPLAY_STATUS_OPTIONS: readonly DisplayStatus[] = [
  'UPLOADED',
  'PROCESSING',
  'FAILED',
  'EXTRACTED',
  'NEEDS_REVIEW',
  'APPROVED',
  'REJECTED',
];

export const SORT_FIELDS = [
  'createdAt',
  'invoiceNumber',
  'vendorName',
  'invoiceDate',
  'dueDate',
  'totalAmount',
] as const;
export type SortField = (typeof SORT_FIELDS)[number];

export const PAGE_SIZE = 25;
export const DEFAULT_SORT = 'createdAt:desc';

const optional = <T extends z.ZodType>(schema: T) => schema.or(z.literal('')).catch('');

const date = z.iso.date();
// A trailing point is allowed so that "12." survives while being typed.
const amount = z.string().regex(/^\d{1,16}(\.\d{0,2})?$/);

const listSchema = z.object({
  q: z.string().catch(''),
  displayStatus: optional(z.enum(DISPLAY_STATUS_OPTIONS)),
  processingStatus: optional(z.enum(PROCESSING_STATUS_VALUES)),
  reviewStatus: optional(z.enum(REVIEW_STATUS_VALUES)),
  approvalStatus: optional(z.enum(APPROVAL_STATUS_VALUES)),
  paymentStatus: optional(z.enum(PAYMENT_STATUS_VALUES)),
  vendorId: optional(z.uuid()),
  from: optional(date),
  to: optional(date),
  amountMin: optional(amount),
  amountMax: optional(amount),
  sort: z
    .string()
    .regex(new RegExp(`^(${SORT_FIELDS.join('|')}):(asc|desc)$`))
    .catch(DEFAULT_SORT),
  page: z.coerce.number().int().min(1).catch(1),
});

export type ListParams = z.infer<typeof listSchema>;
export type FilterKey = Exclude<keyof ListParams, 'sort' | 'page'>;

export const FILTER_KEYS = Object.keys(listSchema.shape).filter(
  (key): key is FilterKey => key !== 'sort' && key !== 'page',
);

export function parseListParams(search: URLSearchParams): ListParams {
  const raw = Object.fromEntries(
    Object.keys(listSchema.shape).map((key) => [key, search.get(key) ?? '']),
  );
  return listSchema.parse(raw);
}

/** A changed filter or sort always returns to the first page. */
export function withChange(params: ListParams, change: Partial<ListParams>): URLSearchParams {
  const next = { ...params, page: 1, ...change };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) {
    const isDefault = (key === 'page' && value === 1) || (key === 'sort' && value === DEFAULT_SORT);
    if (value !== '' && !isDefault) search.set(key, String(value));
  }
  return search;
}

/** The API rejects a reversed range, so it is reported here instead of sent. */
export function rangeError({ from, to, amountMin, amountMax }: ListParams): string | null {
  if (from && to && from > to) return 'The "from" date is after the "to" date.';
  if (amountMin && amountMax && compareAmounts(amountMin, amountMax) > 0) {
    return 'The minimum amount is larger than the maximum.';
  }
  return null;
}


export function toApiQuery(params: ListParams): Record<string, string | number> {
  const complete = (value: string) => value.replace(/\.$/, '');
  return {
    ...params,
    q: params.q.trim(),
    amountMin: complete(params.amountMin),
    amountMax: complete(params.amountMax),
    pageSize: PAGE_SIZE,
  };
}
