import type { AssistantResults, AssistantRunResult } from "@/types/assistant";
import { FileCard } from "./FileCard";
import { fileRows } from "./file-rows";
import type { Staged } from "./file-routing";
import { NewRun } from "./NewRun";
import type { StartState } from "./use-assistant-run";

/** The documents of this chat: what was sent, how each file is doing, and what can be done. */
export function FilesPanel({
  run,
  results,
  state,
  onStart,
  onPreview,
  onRemoveInvoice,
  onRemoveStatement,
}: {
  run: AssistantRunResult | null;
  results: AssistantResults | undefined;
  state: StartState;
  onStart: (staged: Staged) => void;
  onPreview: (invoiceId: string) => void;
  onRemoveInvoice: (invoiceId: string) => void;
  onRemoveStatement: () => void;
}) {
  return (
    <section aria-labelledby="files-title" className="space-y-2">
      <h2 id="files-title" className="sr-only">
        {run ? "Files in this run" : "Add files"}
      </h2>
      {run ? (
        <ul
          aria-label="Uploaded files"
          className="divide-y rounded-lg border bg-card"
        >
          {fileRows(run, results).map((row) => (
            <FileCard
              key={row.key}
              row={row}
              onPreview={() => row.invoiceId && onPreview(row.invoiceId)}
              onRemove={() =>
                row.kind === "Bank statement"
                  ? onRemoveStatement()
                  : row.invoiceId && onRemoveInvoice(row.invoiceId)
              }
            />
          ))}
        </ul>
      ) : (
        <NewRun state={state} onStart={onStart} />
      )}
    </section>
  );
}
