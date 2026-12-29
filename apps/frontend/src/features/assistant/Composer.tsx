import { FileSpreadsheet, FileText, X } from "lucide-react";
import { Callout } from "@/components/app/Callout";
import { FileDropZone } from "@/components/app/FileDropZone";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import type { AssistantLimits } from "@/types/assistant";
import { formatFileSize } from "../invoices/upload/file-checks";
import { ASSISTANT_ACCEPT, type Staged } from "./file-routing";
import type { StartState } from "./use-assistant-run";

export function StagedFile({
  file,
  kind,
  onRemove,
}: {
  file: File;
  kind: string;
  onRemove: () => void;
}) {
  const Icon = kind === "Bank statement" ? FileSpreadsheet : FileText;
  return (
    <li className="flex items-center gap-3 rounded-lg border bg-card p-2 text-sm">
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 break-all font-medium">{file.name}</span>
      <span className="text-xs text-muted-foreground">
        {kind} · {formatFileSize(file.size)}
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${file.name}`}
        onClick={onRemove}
      >
        <X aria-hidden />
      </Button>
    </li>
  );
}

/** Where the user hands over the invoices and, optionally, the bank statement. */
export function Composer({
  limits,
  staged,
  problems,
  state,
  onFiles,
  onRemoveInvoice,
  onRemoveStatement,
  onStart,
}: {
  limits: AssistantLimits;
  staged: Staged;
  problems: string[];
  state: StartState;
  onFiles: (files: File[]) => void;
  onRemoveInvoice: (file: File) => void;
  onRemoveStatement: () => void;
  onStart: () => void;
}) {
  const uploading = state.phase === "uploading";
  const hasFiles = staged.invoices.length > 0 || staged.statement !== null;
  return (
    <section aria-labelledby="composer-title" className="space-y-3">
      <h2 id="composer-title" className="sr-only">
        Add files
      </h2>
      <FileDropZone
        compact
        title="Drop invoices and the bank statement here, or choose files"
        hint={`Invoices: PDF, JPG or PNG, up to ${limits.maxInvoiceMb} MB each, ${limits.maxInvoices} at a time. Bank statement (optional): one CSV, up to ${limits.maxStatementMb} MB.`}
        inputLabel="Choose invoices and bank statement"
        accept={ASSISTANT_ACCEPT}
        onFiles={onFiles}
      />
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
        <ul aria-label="Files to process" className="space-y-2">
          {staged.invoices.map((file) => (
            <StagedFile
              key={`${file.name}-${file.size}`}
              file={file}
              kind="Invoice"
              onRemove={() => onRemoveInvoice(file)}
            />
          ))}
          {staged.statement && (
            <StagedFile
              file={staged.statement}
              kind="Bank statement"
              onRemove={onRemoveStatement}
            />
          )}
        </ul>
      )}
      {hasFiles && !staged.statement && (
        <p className="text-sm text-muted-foreground">
          No bank statement added. The invoices will be extracted, and you will
          reconcile manually.
        </p>
      )}
      {state.phase === "error" && (
        <Callout tone="danger" title="The run could not be started">
          {state.message}
        </Callout>
      )}
      {uploading && (
        <div className="flex items-center gap-2">
          <Progress
            value={Math.round(state.progress * 100)}
            label="Uploading files"
          />
          <span className="w-16 text-right text-sm tabular-nums">
            {state.progress < 1
              ? `${Math.round(state.progress * 100)}%`
              : "Saving…"}
          </span>
        </div>
      )}
      <Button
        className="w-full"
        disabled={!hasFiles || uploading}
        onClick={onStart}
      >
        Start processing
      </Button>
    </section>
  );
}
