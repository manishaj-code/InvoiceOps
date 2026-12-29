/**
 * One row per file of the current upload, for the document panel. Pure, so every status and
 * every message a user can read next to a file is covered by a test.
 */
import type { Tone } from "@/components/app/status-tones";
import type { AssistantResults, AssistantRunResult } from "@/types/assistant";

export interface FileRow {
  key: string;
  name: string;
  kind: "Invoice" | "Bank statement";
  /** A status the chip knows, unless `label` and `tone` override it. */
  status: string;
  label?: string;
  tone?: Tone;
  /** What to tell the user about this file, when there is something. */
  note: string | null;
  /** The invoice record, when one was created. */
  invoiceId: string | null;
  /** Extraction finished and left something to show. */
  previewable: boolean;
  removable: boolean;
}

export function fileRows(
  run: AssistantRunResult,
  results: AssistantResults | undefined,
): FileRow[] {
  const byId = new Map(
    results?.invoices.map((invoice) => [invoice.invoiceId, invoice]),
  );
  const rows: FileRow[] = run.invoices.map((file, index) => {
    if (file.status === "REJECTED" || file.invoiceId === null) {
      return {
        key: `rejected-${index}`,
        name: file.fileName,
        kind: "Invoice",
        status: "FAILED",
        label: "Not accepted",
        note: file.error?.message ?? "The file could not be stored.",
        invoiceId: null,
        previewable: false,
        removable: false,
      };
    }
    const invoice = byId.get(file.invoiceId);
    const failed = Boolean(invoice?.error);
    return {
      key: file.invoiceId,
      name: file.fileName,
      kind: "Invoice",
      status: failed ? "FAILED" : (invoice?.displayStatus ?? "QUEUED"),
      note: invoice?.error ?? null,
      invoiceId: file.invoiceId,
      previewable: Boolean(invoice?.finished) && !failed,
      removable: true,
    };
  });

  const { statement } = run;
  if (statement.status === "NOT_PROVIDED") return rows;
  const failed =
    statement.status === "NEEDS_MAPPING" || statement.status === "REJECTED";
  rows.push({
    key: "statement",
    name: statement.fileName,
    kind: "Bank statement",
    status: failed ? "FAILED" : "SUCCEEDED",
    label: failed
      ? "Not imported"
      : statement.status === "ALREADY_IMPORTED"
        ? "Already imported"
        : "Imported",
    note: failed ? statement.message : null,
    invoiceId: null,
    previewable: false,
    removable: true,
  });
  return rows;
}
