import type { UploadItem } from './use-upload-queue';

export interface UploadSummary {
  /** Stored without a warning. */
  uploaded: number;
  /** Stored, but the API found the same file or invoice before. */
  duplicates: number;
  /** Refused by the browser's checks or by the API. */
  rejected: number;
  /** The request itself failed; the file may be tried again. */
  failed: number;
  /** The first stored invoice, for "Open first invoice". */
  firstInvoiceId: string | null;
}

/** Null until every file has an outcome, so the summary appears once at the end. */
export function summarizeUploads(items: readonly UploadItem[]): UploadSummary | null {
  if (items.length === 0) return null;
  if (items.some(({ state }) => state.phase === 'waiting' || state.phase === 'uploading')) {
    return null;
  }
  const summary: UploadSummary = {
    uploaded: 0,
    duplicates: 0,
    rejected: 0,
    failed: 0,
    firstInvoiceId: null,
  };
  for (const { state } of items) {
    if (state.phase === 'invalid') summary.rejected++;
    else if (state.phase === 'error') summary.failed++;
    else if (state.phase === 'done') {
      if (state.result.status === 'REJECTED') summary.rejected++;
      else {
        if (state.result.warnings.length > 0) summary.duplicates++;
        else summary.uploaded++;
        summary.firstInvoiceId ??= state.result.invoiceId;
      }
    }
  }
  return summary;
}
