import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { invoiceKeys } from '@/features/invoices/api';
import { api } from '@/services/api';
import type { ProcessingStatus } from '@/types/enums';
import type {
  CorrectionRequest,
  CorrectionResult,
  Decision,
  DuplicateMatch,
  ReviewFieldsRequest,
  ReviewFieldsResult,
  Validation,
} from '@/types/review';

// The checks are written when processing ends, so the processing status is part of
// the key: a panel opened while the invoice was still processing refetches on success.
export const useValidation = (invoiceId: string, processingStatus?: ProcessingStatus) =>
  useQuery({
    queryKey: ['invoices', 'validation', invoiceId, processingStatus] as const,
    queryFn: ({ signal }) => api.get<Validation>(`/invoices/${invoiceId}/validation`, { signal }),
  });

export const useDuplicates = (invoiceId: string, processingStatus?: ProcessingStatus) =>
  useQuery({
    queryKey: ['invoices', 'duplicates', invoiceId, processingStatus] as const,
    queryFn: ({ signal }) =>
      api.get<DuplicateMatch[]>(`/invoices/${invoiceId}/duplicates`, {
        signal,
      }),
  });

/**
 * Every review action changes several views of the invoice, so all are fetched
 * again, after a failure too: a refused change usually means they are stale.
 */
function useReviewAction<V, R>(run: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: invoiceKeys.all }),
  });
}

export const useCorrectInvoice = (invoiceId: string) =>
  useReviewAction((body: CorrectionRequest) =>
    api.patch<CorrectionResult>(`/invoices/${invoiceId}`, body),
  );

export function reportSaved({ checksRefreshed }: CorrectionResult) {
  if (checksRefreshed) toast.success('Correction saved');
  else toast.warning('Saved, but validation could not run. Use Revalidate.');
}

export const useMarkFieldsReviewed = (invoiceId: string) =>
  useReviewAction((body: ReviewFieldsRequest) =>
    api.post<ReviewFieldsResult>(`/invoices/${invoiceId}/fields/review`, body),
  );

export function reportReviewed({ reviewedFieldKeys, checksRefreshed }: ReviewFieldsResult) {
  const count = reviewedFieldKeys.length;
  if (count === 0) toast.info('Nothing was waiting for review');
  else if (checksRefreshed)
    toast.success(
      count === 1 ? '1 field marked as reviewed' : `${count} fields marked as reviewed`,
    );
  else toast.warning('Marked as reviewed, but validation could not run. Use Revalidate.');
}

export const useRevalidate = (invoiceId: string) =>
  useReviewAction(() => api.post(`/invoices/${invoiceId}/validate`));

export const useSubmitForApproval = (invoiceId: string) =>
  useReviewAction(() => api.post(`/invoices/${invoiceId}/submit`));

export const useDecideDuplicate = () =>
  useReviewAction(({ id, decision }: { id: string; decision: Decision }) =>
    api.post(`/duplicates/${id}/decision`, { decision }),
  );
