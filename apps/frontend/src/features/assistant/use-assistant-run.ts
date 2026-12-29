import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useProfile } from "@/features/auth/auth-context";
import type { AssistantRunResult } from "@/types/assistant";
import { startRun, useRefreshInvoices, type RunRef } from "./api";
import type { Staged } from "./file-routing";
import { mergeRuns, withoutInvoice, withoutStatement } from "./run-edit";
import { loadRun, saveRun } from "./run-storage";

export type StartState =
  | { phase: "idle" }
  | { phase: "uploading"; progress: number }
  | { phase: "error"; message: string };

/** The reference the server needs to find this run's invoices and statement. */
export const runRef = (run: AssistantRunResult | null): RunRef | null =>
  run && { invoiceIds: run.invoiceIds, statementId: run.statement.statementId };

export function useAssistantRun() {
  const { organization, user } = useProfile();
  const owner = useMemo(
    () => ({ organizationId: organization.id, userId: user.id }),
    [organization.id, user.id],
  );
  const [run, setRun] = useState<AssistantRunResult | null>(() =>
    loadRun(owner),
  );
  const [state, setState] = useState<StartState>({ phase: "idle" });
  const refreshInvoices = useRefreshInvoices();
  // The newest run, for an upload that finishes after the run was edited.
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  }, [run]);

  /** Uploads files into the chat; returns what this upload did, or null when it failed. */
  const start = useCallback(
    async (
      staged: Staged,
      /** Replaces the current run, and only once the upload has succeeded. */
      { fresh = false } = {},
    ): Promise<AssistantRunResult | null> => {
      setState({ phase: "uploading", progress: 0 });
      try {
        const result = await startRun(staged, (progress) =>
          setState({ phase: "uploading", progress }),
        );
        const next = mergeRuns(fresh ? null : latest.current, result);
        latest.current = next;
        saveRun(owner, next);
        setRun(next);
        setState({ phase: "idle" });
        refreshInvoices();
        return result;
      } catch (error) {
        setState({ phase: "error", message: (error as Error).message });
        return null;
      }
    },
    [owner, refreshInvoices],
  );

  const reset = useCallback(() => {
    saveRun(owner, null);
    setRun(null);
    setState({ phase: "idle" });
  }, [owner]);

  /** Changes what this tab shows and sends. The record itself is never touched. */
  const edit = useCallback(
    (change: (current: AssistantRunResult) => AssistantRunResult | null) => {
      const next = run && change(run);
      saveRun(owner, next);
      setRun(next);
    },
    [owner, run],
  );
  const removeInvoice = useCallback(
    (invoiceId: string) =>
      edit((current) => withoutInvoice(current, invoiceId)),
    [edit],
  );
  const removeStatement = useCallback(() => edit(withoutStatement), [edit]);

  return { owner, run, state, start, reset, removeInvoice, removeStatement };
}
