import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { refreshMoneyViews } from '@/services/refresh-money';
import type { InvoiceSummary } from '@/types/invoices';
import type {
  AllocationRequest,
  CreatePaymentRequest,
  InvoicePayments,
  PaymentDetail,
  PaymentSummary,
} from '@/types/payments';

export const PAYMENTS_PAGE_SIZE = 25;
/** The API's largest page of invoices. */
export const CANDIDATE_LIMIT = 100;

export const usePayments = (query: Record<string, string | number>) =>
  useQuery({
    queryKey: ['payments', 'list', query] as const,
    queryFn: ({ signal }) =>
      api.getPage<PaymentSummary>('/payments', {
        query: { ...query, pageSize: PAYMENTS_PAGE_SIZE },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export const usePayment = (id: string) =>
  useQuery({
    queryKey: ['payments', 'detail', id] as const,
    queryFn: ({ signal }) => api.get<PaymentDetail>(`/payments/${id}`, { signal }),
  });

// Under `invoices`, so anything that refreshes an invoice refreshes this too.
const invoicePaymentsQuery = (invoiceId: string) => ({
  queryKey: ['invoices', 'payments', invoiceId] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    api.get<InvoicePayments>(`/invoices/${invoiceId}/payments`, { signal }),
});

export const useInvoicePayments = (invoiceId: string, enabled = true) =>
  useQuery({
    ...invoicePaymentsQuery(invoiceId),
    enabled: enabled && invoiceId !== '',
  });

/** The settlement of each invoice that has been chosen in an allocation form. */
export const useSettlements = (invoiceIds: string[]) =>
  useQueries({
    queries: invoiceIds.map(invoicePaymentsQuery),
    combine: (results) => ({
      byInvoice: new Map(
        results.flatMap((result) => (result.data ? [[result.data.invoiceId, result.data]] : [])),
      ),
      error: results.find((result) => result.error)?.error ?? null,
    }),
  });

/** Approved invoices of one vendor; the form narrows them to what can be paid. */
export const useApprovedInvoices = (vendorId: string) =>
  useQuery({
    queryKey: ['invoices', 'payable', vendorId] as const,
    queryFn: ({ signal }) =>
      api.getPage<InvoiceSummary>('/invoices', {
        query: {
          vendorId,
          approvalStatus: 'APPROVED',
          sort: 'dueDate:asc',
          pageSize: CANDIDATE_LIMIT,
        },
        signal,
      }),
    enabled: vendorId !== '',
  });

/** Failures are toasted and everything is fetched again: balances may have moved. */
function usePaymentAction<V, R>(run: (variables: V) => Promise<R>, done?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    // Said here, not by the caller: a refresh may remove the form that sent it.
    onSuccess: () => {
      if (done) toast.success(done);
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => refreshMoneyViews(queryClient),
  });
}

export const useCreatePayment = () =>
  usePaymentAction(({ body, key }: { body: CreatePaymentRequest; key: string }) =>
    api.post<PaymentDetail>('/payments', body, { idempotencyKey: key }),
  );

export const useAllocate = (paymentId: string) =>
  usePaymentAction(
    ({ body, key }: { body: AllocationRequest; key: string }) =>
      api.post<PaymentDetail>(`/payments/${paymentId}/allocations`, body, { idempotencyKey: key }),
    'Payment applied',
  );

export const useReverseAllocation = (paymentId: string) =>
  usePaymentAction(({ allocationId, reason }: { allocationId: string; reason: string }) =>
    api.post<PaymentDetail>(`/payments/${paymentId}/allocations/${allocationId}/reverse`, {
      reason,
    }),
  );

export const useVoidPayment = (paymentId: string) =>
  usePaymentAction((reason: string) =>
    api.post<PaymentDetail>(`/payments/${paymentId}/void`, { reason }),
  );

export const useAdjustInvoice = (invoiceId: string) =>
  usePaymentAction((body: { amount: string; reason: string }) =>
    api.post<InvoicePayments>(`/invoices/${invoiceId}/adjustments`, body),
  );
