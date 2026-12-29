import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { refreshMoneyViews } from '@/services/refresh-money';
import type { InvoiceSummary } from '@/types/invoices';
import type { PaymentSummary } from '@/types/payments';
import type {
  MergeResult,
  Vendor,
  VendorDetail,
  VendorInput,
  VendorLinkResult,
  VendorSuggestions,
} from '@/types/vendors';

export const VENDORS_PAGE_SIZE = 25;
export const HISTORY_PAGE_SIZE = 10;
/** The API's largest page; a picker narrows longer lists by searching. */
export const PICKER_PAGE_SIZE = 100;

export interface VendorListQuery {
  q: string;
  state: 'ACTIVE' | 'INACTIVE' | 'ALL';
  page: number;
  sort?: string;
  pageSize?: number;
}

export const useVendors = (query: VendorListQuery) =>
  useQuery({
    queryKey: ['vendors', 'list', query] as const,
    queryFn: ({ signal }) =>
      api.getPage<Vendor>('/vendors', {
        query: { pageSize: VENDORS_PAGE_SIZE, ...query },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export const useVendor = (id: string) =>
  useQuery({
    queryKey: ['vendors', 'detail', id] as const,
    queryFn: ({ signal }) => api.get<VendorDetail>(`/vendors/${id}`, { signal }),
    enabled: id !== '',
  });

const useHistory = <T>(id: string, kind: 'invoices' | 'payments', page: number) =>
  useQuery({
    queryKey: ['vendors', kind, id, page] as const,
    queryFn: ({ signal }) =>
      api.getPage<T>(`/vendors/${id}/${kind}`, {
        query: { page, pageSize: HISTORY_PAGE_SIZE },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export const useVendorInvoices = (id: string, page: number) =>
  useHistory<InvoiceSummary>(id, 'invoices', page);

export const useVendorPayments = (id: string, page: number) =>
  useHistory<PaymentSummary>(id, 'payments', page);

export const useVendorSuggestions = (name: string, gstin: string) =>
  useQuery({
    queryKey: ['vendors', 'suggest', name, gstin] as const,
    queryFn: ({ signal }) =>
      api.get<VendorSuggestions>('/vendors/suggest', {
        query: { name, gstin },
        signal,
      }),
    enabled: name !== '' || gstin !== '',
  });

/** Failures are toasted and everything is fetched again: the view may be stale. */
function useVendorAction<V, R>(run: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => refreshMoneyViews(queryClient),
  });
}

export const useSaveVendor = (id?: string) =>
  useVendorAction((body: Partial<VendorInput>) =>
    id ? api.patch<Vendor>(`/vendors/${id}`, body) : api.post<Vendor>('/vendors', body),
  );

export const useDeactivateVendor = (id: string) =>
  useVendorAction(() => api.post<Vendor>(`/vendors/${id}/deactivate`));

export const useMergeVendor = (id: string) =>
  useVendorAction((intoId: string) =>
    api.post<MergeResult>(`/vendors/${id}/merge`, { intoId, confirm: true }),
  );

/** Adds the vendor printed on the invoice as a record and links it. */
export const useCreateVendorFromInvoice = (invoiceId: string) =>
  useVendorAction(() => api.post<VendorLinkResult>(`/invoices/${invoiceId}/vendor/create`));

export const useLinkVendor = (invoiceId: string) =>
  useVendorAction((vendorId: string) =>
    api.post<VendorLinkResult>(`/invoices/${invoiceId}/vendor`, { vendorId }),
  );
