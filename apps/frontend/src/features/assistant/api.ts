import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/services/api";
import type {
  AssistantLimits,
  AssistantResults,
  AssistantRunResult,
} from "@/types/assistant";
import { saveFile } from "@/utils/save-file";
import { invoiceKeys } from "../invoices/api";
import type { Staged } from "./file-routing";

/** Field names the API expects (contracts section 15). */
const INVOICE_FIELD = "files[]";
const STATEMENT_FIELD = "statement";
const POLL_MS = 3_000;

export const assistantKeys = {
  limits: ["assistant", "limits"] as const,
  results: (invoiceIds: readonly string[], statementId: string | null) =>
    ["assistant", "results", invoiceIds, statementId] as const,
};

/** What the server needs to find a run again; it keeps no run of its own. */
export interface RunRef {
  invoiceIds: readonly string[];
  statementId: string | null;
}

const queryOf = ({ invoiceIds, statementId }: RunRef) => ({
  invoiceIds: invoiceIds.join(","),
  statementId,
});

export const useAssistantLimits = () =>
  useQuery({
    queryKey: assistantKeys.limits,
    queryFn: ({ signal }) =>
      api.get<AssistantLimits>("/assistant/limits", { signal }),
    staleTime: Infinity,
  });

export function startRun(
  staged: Staged,
  onProgress: (fraction: number) => void,
) {
  const form = new FormData();
  for (const file of staged.invoices) form.append(INVOICE_FIELD, file);
  if (staged.statement) form.append(STATEMENT_FIELD, staged.statement);
  return api.upload<AssistantRunResult>("/assistant/runs", form, onProgress);
}

/** Refreshes itself until every invoice has finished extraction. */
export const useAssistantResults = (run: RunRef | null) =>
  useQuery({
    queryKey: assistantKeys.results(
      run?.invoiceIds ?? [],
      run?.statementId ?? null,
    ),
    queryFn: ({ signal }) =>
      api.get<AssistantResults>("/assistant/results", {
        query: queryOf(run!),
        signal,
      }),
    enabled: run !== null && run.invoiceIds.length > 0,
    // Adding files changes the key: earlier uploads stay on screen meanwhile.
    placeholderData: run ? keepPreviousData : undefined,
    refetchInterval: (query) =>
      query.state.data?.allFinished ? false : POLL_MS,
  });

export function useAssistantExport(run: RunRef | null) {
  return useMutation({
    mutationFn: async () => {
      const file = await api.getFile("/assistant/export", {
        query: queryOf(run!),
      });
      saveFile(file.blob, file.fileName ?? "invoiceops-assistant.xlsx");
    },
    onError: (error: Error) =>
      toast.error(`Could not download the Excel file: ${error.message}`),
  });
}

/** Lets the invoice list show the new invoices without a manual refresh. */
export function useRefreshInvoices() {
  const queryClient = useQueryClient();
  return () =>
    void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
}
