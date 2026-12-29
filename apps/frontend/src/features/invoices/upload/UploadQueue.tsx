import { FileImage, FileText, X } from 'lucide-react';
import { Link } from 'react-router';
import { StatusChip } from '@/components/app/StatusChip';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useInvoiceJob } from '../api';
import { formatFileSize } from './file-checks';
import type { UploadItem } from './use-upload-queue';

/** Follows a stored invoice through Queued → Processing → Processed without leaving the page. */
function ProcessingChip({ invoiceId }: { invoiceId: string }) {
  const { data } = useInvoiceJob(invoiceId);
  if (!data) return null;
  return <StatusChip status={data.processingStatus} />;
}

function Outcome({ item, onRetry }: { item: UploadItem; onRetry: () => void }) {
  const { state } = item;
  switch (state.phase) {
    case 'waiting':
      return <StatusChip label="Waiting" tone="neutral" />;
    case 'uploading': {
      const percent = Math.round(state.progress * 100);
      return (
        <div className="flex items-center gap-2">
          <Progress value={percent} label={`Uploading ${item.file.name}`} />
          {/* All bytes sent; the server is still checking and storing them. */}
          <span className="w-16 text-right text-sm tabular-nums">
            {percent < 100 ? `${percent}%` : 'Saving…'}
          </span>
        </div>
      );
    }
    case 'invalid':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip label="Rejected" tone="danger" />
          <p className="text-sm text-destructive">Not uploaded: {state.message}</p>
        </div>
      );
    case 'error':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip label="Failed" tone="danger" />
          <p className="text-sm text-destructive">Upload failed: {state.message}</p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      );
    case 'done': {
      const { result } = state;
      if (result.status === 'REJECTED') {
        return (
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip label="Rejected" tone="danger" />
            <p className="text-sm text-destructive">Rejected: {result.error?.message}</p>
          </div>
        );
      }
      return (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip label="Uploaded" tone="success" />
            {result.invoiceId && <ProcessingChip invoiceId={result.invoiceId} />}
            <Link className="text-sm font-medium underline" to={`/invoices/${result.invoiceId}`}>
              View invoice
            </Link>
          </div>
          {result.warnings.map((warning) => (
            <p key={warning.matchedInvoiceId} className="text-sm text-warning-ink">
              <StatusChip label="Possible duplicate" tone="warning" /> {warning.message}{' '}
              <Link className="underline" to={`/invoices/${warning.matchedInvoiceId}`}>
                View the matching invoice
              </Link>
            </p>
          ))}
        </div>
      );
    }
  }
}

export function UploadQueue({
  items,
  onRetry,
  onRemove,
  onClearFinished,
}: {
  items: UploadItem[];
  onRetry: (item: UploadItem) => void;
  onRemove: (key: number) => void;
  onClearFinished: () => void;
}) {
  if (items.length === 0) return null;
  const finished = items.some(
    (item) => item.state.phase === 'done' || item.state.phase === 'invalid',
  );
  return (
    <section aria-labelledby="upload-queue-title" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="upload-queue-title" className="text-base font-semibold">
          Upload queue{' '}
          <span className="text-sm font-normal text-muted-foreground">
            {items.length} {items.length === 1 ? 'file' : 'files'}
          </span>
        </h2>
        {finished && (
          <Button variant="ghost" size="sm" onClick={onClearFinished}>
            Clear completed
          </Button>
        )}
      </div>
      <ul aria-label="Files" aria-live="polite" className="space-y-2">
      {items.map((item) => {
        const Icon = /\.pdf$/i.test(item.file.name) ? FileText : FileImage;
        return (
          <li key={item.key} className="flex items-start gap-3 rounded-lg border bg-card p-3">
            <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium break-all">{item.file.name}</span>
                <span className="text-xs text-muted-foreground">{formatFileSize(item.file.size)}</span>
              </p>
              <Outcome item={item} onRetry={() => onRetry(item)} />
            </div>
            {item.state.phase === 'waiting' && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${item.file.name}`}
                onClick={() => onRemove(item.key)}
              >
                <X aria-hidden />
              </Button>
            )}
          </li>
        );
      })}
      </ul>
    </section>
  );
}
