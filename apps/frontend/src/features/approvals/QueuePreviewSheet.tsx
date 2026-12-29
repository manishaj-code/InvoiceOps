/** A side panel with what an approver decides on, without leaving the queue. */
import { Link } from 'react-router';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useExtraction } from '@/features/extraction/api';
import { DecisionSummary } from '@/features/invoices/detail/DecisionSummary';
import { useInvoice } from '@/features/invoices/api';
import type { QueueRow } from '@/types/approvals';

function Preview({ row, locale }: { row: QueueRow; locale: string }) {
  const invoice = useInvoice(row.id);
  const extraction = useExtraction(row.id, invoice.data?.processingStatus ?? row.processingStatus);

  if (invoice.error) return <ErrorState error={invoice.error} onRetry={() => void invoice.refetch()} />;
  if (!invoice.data) return <LoadingState label="Loading the invoice" />;
  return (
    <DecisionSummary
      invoice={invoice.data}
      extraction={extraction.data}
      locale={locale}
      submission={
        row.submittedBy ? { name: row.submittedBy.name, at: row.submittedAt } : undefined
      }
    />
  );
}

export function QueuePreviewSheet({
  row,
  locale,
  onClose,
}: {
  row: QueueRow | null;
  locale: string;
  onClose: () => void;
}) {
  return (
    <Sheet open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-md">
        {row && (
          <>
            <SheetHeader>
              <SheetTitle>{row.invoiceNumber ?? row.fileName ?? 'Invoice'}</SheetTitle>
              <SheetDescription>{row.vendor?.name ?? 'Vendor not set'}</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-4">
              <Preview row={row} locale={locale} />
              <Link to={`/invoices/${row.id}`} className="text-sm font-medium text-primary hover:underline">
                Open full invoice
              </Link>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
