import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type {
  ActivityItem,
  InvoiceDetail,
  InvoiceSummary,
  JobStatusResult,
  UploadLimits,
  UploadResult,
} from '@/types/invoices';
import type { ProcessingStatus } from '@/types/enums';
import { toApiQuery, type ListParams } from './list-params';

/** Matches the field name the API expects (docs/09). */
const UPLOAD_FIELD = 'files[]';

export const invoiceKeys = {
  all: ['invoices'] as const,
  list: (params: ListParams) => ['invoices', 'list', params] as const,
  uploadLimits: ['invoices', 'upload-limits'] as const,
  detail: (id: string) => ['invoices', 'detail', id] as const,
  job: (id: string) => ['invoices', 'job', id] as const,
  activity: (id: string) => ['invoices', 'activity', id] as const,
  // Outside `all`: every download is audited, so invalidation must not repeat it.
  document: (id: string) => ['invoice-document', id] as const,
};

const IN_FLIGHT_POLL_MS = { QUEUED: 5_000, PROCESSING: 2_000 } as const;

/** How often to refresh an invoice that is still being worked on. */
export const pollInterval = (status: ProcessingStatus | undefined) =>
  status === 'QUEUED' || status === 'PROCESSING' ? IN_FLIGHT_POLL_MS[status] : false;

export const useInvoice = (id: string) =>
  useQuery({
    queryKey: invoiceKeys.detail(id),
    queryFn: ({ signal }) => api.get<InvoiceDetail>(`/invoices/${id}`, { signal }),
    refetchInterval: (query) => pollInterval(query.state.data?.processingStatus),
  });

export const useInvoiceJob = (id: string) =>
  useQuery({
    queryKey: invoiceKeys.job(id),
    queryFn: ({ signal }) => api.get<JobStatusResult>(`/invoices/${id}/job`, { signal }),
    refetchInterval: (query) => pollInterval(query.state.data?.processingStatus),
  });

export const useInvoiceActivity = (id: string, status: ProcessingStatus | undefined) =>
  useQuery({
    queryKey: invoiceKeys.activity(id),
    queryFn: ({ signal }) => api.get<ActivityItem[]>(`/invoices/${id}/activity`, { signal }),
    refetchInterval: pollInterval(status),
  });

export const useInvoiceDocument = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: invoiceKeys.document(id),
    queryFn: ({ signal }) => api.getBlob(`/invoices/${id}/document`, { signal }),
    enabled,
    // A stored original never changes.
    staleTime: Infinity,
  });

/** `retry` is for failed invoices; `process` also queues never-queued ones. */
export function useQueueInvoice(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mode: 'process' | 'retry') => api.post(`/invoices/${id}/${mode}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: invoiceKeys.all }),
  });
}

const LIST_POLL_MS = 5_000;

/** The list refreshes itself only while a visible row is still being worked on. */
export const listPollInterval = (rows: readonly Pick<InvoiceSummary, 'processingStatus'>[] | undefined) =>
  rows?.some((row) => row.processingStatus === 'QUEUED' || row.processingStatus === 'PROCESSING')
    ? LIST_POLL_MS
    : false;

export const useInvoices = (params: ListParams) =>
  useQuery({
    queryKey: invoiceKeys.list(params),
    queryFn: ({ signal }) =>
      api.getPage<InvoiceSummary>('/invoices', { query: toApiQuery(params), signal }),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => listPollInterval(query.state.data?.data),
  });

export const useUploadLimits = () =>
  useQuery({
    queryKey: invoiceKeys.uploadLimits,
    queryFn: ({ signal }) => api.get<UploadLimits>('/invoices/upload-limits', { signal }),
  });

/** One file per request, so each one has its own progress and failure. */
export async function uploadInvoice(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<UploadResult> {
  const form = new FormData();
  form.append(UPLOAD_FIELD, file);
  const [result] = await api.upload<UploadResult[]>('/invoices/upload', form, onProgress);
  return result;
}

export interface RetryOutcome {
  retried: number;
  failures: { id: string; message: string }[];
}

/** There is no bulk endpoint: each invoice is retried and reported on its own. */
export function useRetryInvoices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]): Promise<RetryOutcome> => {
      const failures: RetryOutcome['failures'] = [];
      for (const id of ids) {
        try {
          await api.post(`/invoices/${id}/retry`);
        } catch (error) {
          failures.push({ id, message: (error as Error).message });
        }
      }
      return { retried: ids.length - failures.length, failures };
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: invoiceKeys.all }),
  });
}
