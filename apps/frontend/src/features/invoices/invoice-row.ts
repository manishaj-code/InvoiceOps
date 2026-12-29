import type { InvoiceSummary } from '@/types/invoices';
import { formatAmount, formatDate, formatElapsed } from '@/utils/format';

export const invoiceName = (invoice: InvoiceSummary) =>
  invoice.invoiceNumber ?? invoice.fileName ?? 'Unnumbered invoice';

/** Only a failed invoice with a stored document can be retried. */
export const isRetryable = (invoice: InvoiceSummary) =>
  invoice.processingStatus === 'FAILED' && invoice.fileName !== null;

/** Past its due date with nothing settled; `today` is an ISO date (YYYY-MM-DD). */
export const isOverdue = (invoice: InvoiceSummary, today: string) =>
  invoice.dueDate !== null &&
  invoice.dueDate < today &&
  (invoice.paymentStatus === 'UNPAID' || invoice.paymentStatus === 'PARTIALLY_PAID');

export function invoiceTotal({ totalAmount, currency }: InvoiceSummary, locale: string): string {
  if (totalAmount === null) return '—';
  // Without a currency the figure is shown as is rather than guessed.
  return formatAmount(totalAmount, currency, locale);
}

const RELATIVE_LIMIT_DAYS = 7;

/** "5 h ago" for the first week, then the plain date. */
export function formatAdded(createdAt: string, locale: string, now: number = Date.now()): string {
  const elapsed = formatElapsed(createdAt, now);
  const days = (now - new Date(createdAt).getTime()) / 86_400_000;
  if (days >= RELATIVE_LIMIT_DAYS) return formatDate(createdAt.slice(0, 10), locale);
  return elapsed === 'just now' ? elapsed : `${elapsed} ago`;
}

/** Columns hidden by default; the user may show them again. */
export const OPTIONAL_COLUMNS = [
  ['processing', 'Processing'],
  ['review', 'Review'],
  ['approval', 'Approval'],
] as const;
export type OptionalColumn = (typeof OPTIONAL_COLUMNS)[number][0];

export function parseColumns(stored: string): ReadonlySet<OptionalColumn> {
  const known = new Set<string>(OPTIONAL_COLUMNS.map(([key]) => key));
  return new Set(stored.split(',').filter((key): key is OptionalColumn => known.has(key)));
}
