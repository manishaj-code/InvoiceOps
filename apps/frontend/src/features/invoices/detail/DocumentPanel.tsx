import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { DocumentViewer } from '@/components/document-viewer/DocumentViewer';
import type { HighlightBox } from '@/components/document-viewer/HighlightLayer';
import { ErrorState, LoadingState } from '@/components/QueryState';
import type { InvoiceDetail } from '@/types/invoices';
import { invoiceKeys, useInvoiceDocument } from '../api';

export function DocumentPanel({
  invoice,
  highlights,
  onSelect,
}: {
  invoice: InvoiceDetail;
  highlights?: HighlightBox[];
  onSelect?: (sourceId: string) => void;
}) {
  const { id, document } = invoice;
  const queryClient = useQueryClient();
  const file = useInvoiceDocument(id, document !== null);

  // Opening the document is audited, so the activity list is now behind.
  useEffect(() => {
    if (file.dataUpdatedAt) {
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.activity(id) });
    }
  }, [file.dataUpdatedAt, id, queryClient]);

  if (!document) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Demo seed record – no document</p>
        <p>This sample invoice was created without a file, so there is nothing to preview.</p>
      </div>
    );
  }
  if (file.error) return <ErrorState error={file.error} onRetry={() => void file.refetch()} />;
  if (!file.data) return <LoadingState label="Loading document" />;
  return (
    <DocumentViewer
      key={id}
      blob={file.data}
      mimeType={document.mimeType}
      fileName={document.fileName}
      highlights={highlights}
      onSelect={onSelect}
    />
  );
}
