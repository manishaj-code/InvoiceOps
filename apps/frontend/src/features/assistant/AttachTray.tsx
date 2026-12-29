/** Files picked or dropped into a running conversation, checked before anything is sent. */
import { useState } from "react";
import { Callout } from "@/components/app/Callout";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { AssistantRunResult } from "@/types/assistant";
import { useAssistantLimits } from "./api";
import { StagedFile } from "./Composer";
import { EMPTY_STAGED, stageFiles, type Staged } from "./file-routing";
import type { StartState } from "./use-assistant-run";

export function useAttachments({
  run,
  state,
  onUpload,
}: {
  run: AssistantRunResult | null;
  state: StartState;
  /** Resolves to false when nothing was stored, so the files are kept for another try. */
  onUpload: (staged: Staged) => Promise<boolean>;
}) {
  const limits = useAssistantLimits();
  const [staged, setStaged] = useState<Staged>(EMPTY_STAGED);
  const [problems, setProblems] = useState<string[]>([]);
  const hasFiles = staged.invoices.length > 0 || staged.statement !== null;
  const uploading = state.phase === "uploading";

  const add = (files: File[]) => {
    if (files.length === 0) return;
    if (!limits.data) {
      setProblems([
        "The upload limits are not available yet. Try again in a moment",
      ]);
      void limits.refetch();
      return;
    }
    const statement = run?.statement;
    const next = stageFiles(staged, files, limits.data, {
      invoiceCount: run?.invoiceIds.length ?? 0,
      statementName: statement?.statementId ? statement.fileName : null,
    });
    setStaged(next.staged);
    setProblems(next.problems);
  };

  const send = async () => {
    const sent = staged;
    if (await onUpload(sent)) {
      // Files added while this upload ran stay staged.
      setStaged((now) => ({
        invoices: now.invoices.filter((file) => !sent.invoices.includes(file)),
        statement: now.statement === sent.statement ? null : now.statement,
      }));
      setProblems([]);
    }
  };

  const tray = (hasFiles || problems.length > 0) && (
    <div className="space-y-2">
      {problems.length > 0 && (
        <Callout tone="warning" title="Some files were not added">
          <ul className="list-disc pl-5">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Callout>
      )}
      {hasFiles && (
        <>
          <ul aria-label="Files to add" className="space-y-2">
            {staged.invoices.map((file) => (
              <StagedFile
                key={`${file.name}-${file.size}`}
                file={file}
                kind="Invoice"
                onRemove={() =>
                  setStaged({
                    ...staged,
                    invoices: staged.invoices.filter((f) => f !== file),
                  })
                }
              />
            ))}
            {staged.statement && (
              <StagedFile
                file={staged.statement}
                kind="Bank statement"
                onRemove={() => setStaged({ ...staged, statement: null })}
              />
            )}
          </ul>
          {state.phase === "error" && (
            <Callout tone="danger" title="The files could not be added">
              {state.message}
            </Callout>
          )}
          {uploading && (
            <Progress
              value={Math.round(state.progress * 100)}
              label="Uploading files"
            />
          )}
          <Button
            type="button"
            size="sm"
            disabled={uploading}
            onClick={() => void send()}
          >
            Add to chat
          </Button>
        </>
      )}
    </div>
  );

  return { add, tray, hasFiles };
}
