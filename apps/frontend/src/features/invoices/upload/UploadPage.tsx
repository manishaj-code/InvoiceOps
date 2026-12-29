import { Link } from 'react-router';
import { FileDropZone } from '@/components/app/FileDropZone';
import { PageHeader } from '@/components/PageHeader';
import { Callout } from '@/components/app/Callout';
import { Button } from '@/components/ui/button';
import { CardSkeleton } from '@/components/app/skeletons';
import type { UploadLimits } from '@/types/invoices';
import { useUploadLimits } from '../api';
import { ACCEPT_ATTRIBUTE } from './file-checks';
import { summarizeUploads } from './upload-summary';
import { UploadQueue } from './UploadQueue';
import { UploadSummary } from './UploadSummary';
import { useUploadQueue } from './use-upload-queue';

function UploadForm({ limits }: { limits: UploadLimits }) {
  const { items, notice, add, remove, clearFinished, retry } = useUploadQueue(limits);
  const summary = summarizeUploads(items);
  return (
    <>
      <FileDropZone
        title="Drop invoices here or choose files"
        hint={`PDF, JPG or PNG, up to ${limits.maxUploadMb} MB each, ${limits.maxFiles} at a time`}
        inputLabel="Choose invoice files"
        accept={ACCEPT_ATTRIBUTE}
        onFiles={add}
      />
      {notice && <p role="alert">{notice}</p>}
      {summary && <UploadSummary summary={summary} />}
      <UploadQueue
        items={items}
        onRetry={retry}
        onRemove={remove}
        onClearFinished={clearFinished}
      />
    </>
  );
}

export function UploadPage() {
  const { data, error, refetch } = useUploadLimits();
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader
        title="Upload invoices"
        description="Upload PDF or image invoices for AI extraction, duplicate checks, and review."
      >
        <Button variant="outline" asChild>
          <Link to="/invoices">Back to invoices</Link>
        </Button>
      </PageHeader>
      {error ? (
        <Callout tone="danger" title="Could not load upload limits">
          <p>
            Unable to verify file size, format, and batch limits from the InvoiceOps API. Retry to
            enable uploads.
          </p>
          <div className="mt-2 flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Retry
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/invoices">Back to invoices</Link>
            </Button>
          </div>
        </Callout>
      ) : !data ? (
        <CardSkeleton label="Loading upload settings" lines={3} />
      ) : (
        <UploadForm limits={data} />
      )}
    </div>
  );
}
