/**
 * The dashboard's filters live in the URL so a view survives a reload and can be
 * shared. Anything invalid in the URL is ignored.
 */
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';
import type { DashboardFilterValues } from '@/types/dashboard';
import { APPROVAL_STATUS_VALUES, PAYMENT_STATUS_VALUES } from '@/types/enums';

export const NO_FILTERS: DashboardFilterValues = {
  from: '',
  to: '',
  vendorId: '',
  approvalStatus: '',
  paymentStatus: '',
};

const optional = <T extends z.ZodType>(schema: T) => schema.or(z.literal('')).catch('');

const filterSchema = z.object({
  from: optional(z.iso.date()),
  to: optional(z.iso.date()),
  vendorId: optional(z.uuid()),
  approvalStatus: optional(z.enum(APPROVAL_STATUS_VALUES)),
  paymentStatus: optional(z.enum(PAYMENT_STATUS_VALUES)),
});

export function parseDashboardFilters(search: URLSearchParams): DashboardFilterValues {
  const parsed = filterSchema.parse(
    Object.fromEntries(Object.keys(NO_FILTERS).map((key) => [key, search.get(key) ?? ''])),
  );
  // The API refuses a reversed range, so a hand-edited URL cannot send one.
  return parsed.from && parsed.to && parsed.from > parsed.to ? { ...parsed, to: '' } : parsed;
}

export function toDashboardSearch(filters: DashboardFilterValues): URLSearchParams {
  const search = new URLSearchParams();
  for (const key of Object.keys(NO_FILTERS) as (keyof DashboardFilterValues)[]) {
    if (filters[key]) search.set(key, filters[key]);
  }
  return search;
}

export const hasFilters = (filters: DashboardFilterValues): boolean =>
  Object.values(filters).some(Boolean);

export function useDashboardFilters() {
  const [search, setSearch] = useSearchParams();
  const filters = useMemo(() => parseDashboardFilters(search), [search]);
  const setFilters = useCallback(
    // Replacing keeps the back button for page changes, not for every date tweak.
    (next: DashboardFilterValues) => setSearch(toDashboardSearch(next), { replace: true }),
    [setSearch],
  );
  return [filters, setFilters] as const;
}
