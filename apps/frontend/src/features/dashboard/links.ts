/**
 * Where a dashboard figure leads. The invoice list reads the same filters the
 * dashboard sends, so a link lands on exactly the invoices behind the figure.
 */
import { parseListParams, withChange, type ListParams } from '@/features/invoices/list-params';
import type { DashboardFilterValues } from '@/types/dashboard';

const SHARED_KEYS = ['approvalStatus', 'paymentStatus', 'vendorId'] as const;

/**
 * The list URL for the dashboard's filters plus what a card adds. Null when the
 * card contradicts a filter (the list would show a different number than the card).
 */
export function invoicesHref(
  filters: DashboardFilterValues,
  extra: Partial<ListParams> = {},
): string | null {
  for (const key of SHARED_KEYS) {
    if (extra[key] && filters[key] && extra[key] !== filters[key]) return null;
  }
  const query = withChange(parseListParams(new URLSearchParams()), { ...filters, ...extra });
  const text = query.toString();
  return text ? `/invoices?${text}` : '/invoices';
}
