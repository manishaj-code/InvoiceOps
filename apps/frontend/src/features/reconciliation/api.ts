import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError } from '@/services/api';
import { refreshMoneyViews } from '@/services/refresh-money';
import type { ConfirmExplanation, InvestigationResult } from '@/types/investigator';
import type {
  AddedTransaction,
  BankTransaction,
  Candidate,
  ColumnMapping,
  ReconOverview,
  CreateManualTransactionInput,
  ImportedStatement,
  ManualTransactionInput,
  StatementDetail,
  StatementListItem,
  StatementPreview,
} from '@/types/reconciliation';

export const STATEMENTS_PAGE_SIZE = 25;
export const TRANSACTIONS_PAGE_SIZE = 25;

export const useStatements = (page: number) =>
  useQuery({
    queryKey: ['reconciliation', 'list', page] as const,
    queryFn: ({ signal }) =>
      api.getPage<StatementListItem>('/reconciliation', {
        query: { page, pageSize: STATEMENTS_PAGE_SIZE },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export const useStatement = (id: string, query: Record<string, string | number>) =>
  useQuery({
    queryKey: ['reconciliation', 'detail', id, query] as const,
    queryFn: ({ signal }) =>
      api.getWithMeta<StatementDetail>(`/reconciliation/${id}`, {
        query: { ...query, pageSize: TRANSACTIONS_PAGE_SIZE },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export const useReconOverview = () =>
  useQuery({
    queryKey: ['reconciliation', 'overview'] as const,
    queryFn: ({ signal }) => api.get<ReconOverview>('/reconciliation/overview', { signal }),
  });

/** Payments a row could be matched to by hand, closest first. */
export const useCandidates = (transactionId: string, q: string) =>
  useQuery({
    queryKey: ['reconciliation', 'candidates', transactionId, q] as const,
    queryFn: ({ signal }) =>
      api.get<Candidate[]>(`/reconciliation/transactions/${transactionId}/candidates`, {
        query: q ? { q } : {},
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export interface StatementFile {
  file: File;
  mapping?: ColumnMapping;
  accountLabel?: string;
}

function toForm({ file, mapping, accountLabel }: StatementFile): FormData {
  const form = new FormData();
  form.set('file', file);
  if (mapping) form.set('columnMapping', JSON.stringify(mapping));
  if (accountLabel) form.set('accountLabel', accountLabel);
  return form;
}

export const usePreview = () =>
  useMutation({
    mutationFn: (input: StatementFile) =>
      api.post<StatementPreview>('/reconciliation/preview', toForm(input)),
    onError: (error: Error) => toast.error(error.message),
  });

/** For an awaited mutation: its `onError` has already told the person. */
export const reported = () => undefined;

/** Failures are toasted and everything is fetched again: balances may have moved. */
function useReconAction<V, R>(run: (variables: V) => Promise<R>, done?: (result: R) => string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      if (done) toast.success(done(result));
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => refreshMoneyViews(queryClient),
  });
}

export const useImportStatement = () =>
  useReconAction(
    (input: StatementFile) =>
      api.post<ImportedStatement>('/reconciliation/upload', toForm(input)),
    (statement) => `${statement.importedRows} rows imported`,
  );

/** The statement's own queries are dropped first so they are not fetched after it is gone. */
export function useDeleteStatement(statementId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<{ deletedRows: number }>(`/reconciliation/${statementId}`),
    onSuccess: ({ deletedRows }) => {
      queryClient.removeQueries({ queryKey: ['reconciliation', 'detail', statementId] });
      toast.success(`Statement deleted (${deletedRows} rows removed)`);
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => refreshMoneyViews(queryClient),
  });
}

export const useRunMatching =(statementId: string) =>
  useReconAction(
    () => api.post<{ suggestions: number }>(`/reconciliation/${statementId}/run`),
    ({ suggestions }) => `Matching finished: ${suggestions} suggestion(s)`,
  );

export interface ConfirmRequest {
  bankTransactionId: string;
  paymentId: string;
  amount?: string;
  notes?: string;
}

export const useConfirmMatch = (statementId: string) =>
  useReconAction(
    ({ body, key }: { body: ConfirmRequest; key: string }) =>
      api.post<{ matchId: string }>(`/reconciliation/${statementId}/match`, body, {
        idempotencyKey: key,
      }),
    () => 'Match confirmed',
  );

export const useConfirmExact = (statementId: string) =>
  useReconAction(
    () =>
      api.post<{ confirmed: unknown[]; skipped: { reason: string }[] }>(
        `/reconciliation/${statementId}/confirm-exact`,
        { confirm: true },
      ),
    ({ confirmed, skipped }) =>
      `${confirmed.length} match(es) confirmed` +
      (skipped.length ? `, ${skipped.length} skipped: ${skipped[0].reason}` : ''),
  );

export const useRejectMatch = (statementId: string) =>
  useReconAction(
    (body: { matchId: string; reason: string }) =>
      api.post<{ matchId: string }>(`/reconciliation/${statementId}/reject-match`, body),
    () => 'Suggestion rejected',
  );

export const useReverseMatch = () =>
  useReconAction(
    ({ matchId, reason }: { matchId: string; reason: string }) =>
      api.post<{ matchId: string }>(`/reconciliation/matches/${matchId}/reverse`, { reason }),
    () => 'Match reversed',
  );

export interface RecordPaymentRequest {
  vendorId: string;
  reference?: string;
  notes?: string;
  allocations?: { invoiceId: string; amount: string }[];
  allowOverpayment?: boolean;
  reason?: string;
}

export const useRecordPayment = (transactionId: string) =>
  useReconAction(
    ({ body, key }: { body: RecordPaymentRequest; key: string }) =>
      api.post<{ paymentId: string; matchId: string }>(
        `/reconciliation/transactions/${transactionId}/record-payment`,
        body,
        { idempotencyKey: key },
      ),
    () => 'Payment recorded and matched',
  );

/** Explains unmatched rows. The server saves nothing, so it is a query. */
export const useInvestigation = (statementId: string, transactionId?: string) =>
  useQuery({
    queryKey: ['reconciliation', 'investigate', statementId, transactionId ?? 'all'] as const,
    queryFn: () =>
      api.post<InvestigationResult>(
        `/reconciliation/${statementId}/investigate`,
        transactionId ? { transactionId } : {},
      ),
  });

export const useConfirmExplanation = () =>
  useReconAction(
    ({ transactionId, proposalId, key }: ConfirmExplanation) =>
      api.post<{ paymentId: string; matchId: string }>(
        `/reconciliation/transactions/${transactionId}/explanation/confirm`,
        { proposalId },
        { idempotencyKey: key },
      ),
    () => 'Confirmed and matched',
  );

/** The server found an identical row; the person decides whether it is a separate one. */
export const isDuplicateWarning = (error: unknown) =>
  error instanceof ApiError &&
  (error.details as { reason?: string } | undefined)?.reason === 'POSSIBLE_DUPLICATE';

/** A duplicate warning is shown by the form beside the fields, not as a toast. */
function useManualAction<V, R>(run: (variables: V) => Promise<R>, done: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => toast.success(done),
    onError: (error: Error) => {
      if (!isDuplicateWarning(error)) toast.error(error.message);
    },
    onSettled: () => refreshMoneyViews(queryClient),
  });
}

export const useAddTransaction = () =>
  useManualAction(
    (body: CreateManualTransactionInput) =>
      api.post<AddedTransaction>('/reconciliation/transactions', body),
    'Transaction added',
  );

export const useUpdateTransaction = (transactionId: string) =>
  useManualAction(
    (body: ManualTransactionInput) =>
      api.patch<BankTransaction>(`/reconciliation/transactions/${transactionId}`, body),
    'Transaction updated',
  );

export const useDeleteTransaction = (transactionId: string) =>
  useManualAction(
    () =>
      api.delete<{ transactionId: string; statementId: string }>(
        `/reconciliation/transactions/${transactionId}`,
      ),
    'Transaction deleted',
  );
