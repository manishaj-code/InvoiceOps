import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import type {
  DashboardFilterOptions,
  DashboardFilterValues,
  DashboardSummary,
  DashboardTrends,
} from '@/types/dashboard';
import type { InvoiceSummary } from '@/types/invoices';

function useDashboardQuery<T>(resource: 'summary' | 'trends', filters: DashboardFilterValues) {
  return useQuery({
    queryKey: ['dashboard', resource, filters],
    queryFn: ({ signal }) => api.get<T>(`/dashboard/${resource}`, { query: { ...filters }, signal }),
    // The old figures stay up while a filter change loads.
    placeholderData: keepPreviousData,
  });
}

export const useSummary = (filters: DashboardFilterValues) =>
  useDashboardQuery<DashboardSummary>('summary', filters);

export const useTrends = (filters: DashboardFilterValues) =>
  useDashboardQuery<DashboardTrends>('trends', filters);

const RECENT_COUNT = 5;

/** Under `invoices`, so an upload or a decision elsewhere refreshes it. */
export const useRecentInvoices = (filters: DashboardFilterValues, enabled: boolean) =>
  useQuery({
    queryKey: ['invoices', 'recent', filters],
    queryFn: ({ signal }) =>
      api.getPage<InvoiceSummary>('/invoices', {
        query: { ...filters, sort: 'createdAt:desc', pageSize: RECENT_COUNT },
        signal,
      }),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useFilterOptions = () =>
  useQuery({
    queryKey: ['dashboard', 'filters'],
    queryFn: ({ signal }) => api.get<DashboardFilterOptions>('/dashboard/filters', { signal }),
  });
