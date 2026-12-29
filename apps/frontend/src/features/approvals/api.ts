import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { api } from '@/services/api';
import { refreshMoneyViews } from '@/services/refresh-money';
import type { DecisionResult, QueueCounts, QueueRow, ReviewQueue } from '@/types/approvals';

export const QUEUE_PAGE_SIZE = 25;
/** Processing finishes in the background, so the badge is refreshed on its own too. */
const COUNT_POLL_MS = 60_000;

// Under `invoices`, so that any change to an invoice refreshes the queues and counts.
export const approvalKeys = {
  queue: (queue: ReviewQueue, page: number, q: string) =>
    ['invoices', 'review-queue', queue, page, q] as const,
  count: ['invoices', 'review-count'] as const,
};

export const useReviewCounts = (enabled = true) =>
  useQuery({
    queryKey: approvalKeys.count,
    queryFn: ({ signal }) => api.get<QueueCounts>('/approvals/count', { signal }),
    refetchInterval: COUNT_POLL_MS,
    enabled,
  });

export const useReviewQueue = (queue: ReviewQueue, page: number, q: string) =>
  useQuery({
    queryKey: approvalKeys.queue(queue, page, q),
    queryFn: ({ signal }) =>
      api.getPage<QueueRow>('/approvals', {
        query: { queue, page, pageSize: QUEUE_PAGE_SIZE, q },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export type DecisionKind = 'approve' | 'reject' | 'reopen';

/** `version` makes the server refuse a decision taken on values that have changed since. */
export function useDecision(invoiceId: string, version: number) {
  const queryClient = useQueryClient();
  const { keyFor } = useIdempotencyKey();
  return useMutation({
    mutationFn: ({ kind, comment }: { kind: DecisionKind; comment: string }) => {
      const body = { version, ...(comment && { comment }) };
      return api.post<DecisionResult>(`/invoices/${invoiceId}/${kind}`, body, {
        idempotencyKey: keyFor({ kind, invoiceId, ...body }),
      });
    },
    onError: (error: Error) => toast.error(error.message),
    // After a refusal too: it usually means the screen is out of date.
    onSettled: () => refreshMoneyViews(queryClient),
  });
}
