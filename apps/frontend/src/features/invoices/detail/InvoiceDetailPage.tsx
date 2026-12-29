import { useBreadcrumbLabel } from '@/layouts/breadcrumb-label';
import { Link, useParams } from 'react-router';
import { ErrorState } from '@/components/QueryState';
import { DetailSkeleton } from '@/components/app/skeletons';
import { ApiError } from '@/services/api';
import type { InvoiceDetail } from '@/types/invoices';
import { useInvoice } from '../api';
import { DetailHeader } from './DetailHeader';
import { ExtractionWorkspace } from './ExtractionWorkspace';

function InvoiceView({ invoice }: { invoice: InvoiceDetail }) {
  return (
    <div className="space-y-4">
      <DetailHeader invoice={invoice} />
      <ExtractionWorkspace invoice={invoice} />
    </div>
  );
}

export function InvoiceDetailPage() {
  const { invoiceId = '' } = useParams();
  const { data, error, refetch } = useInvoice(invoiceId);
  useBreadcrumbLabel(data ? (data.invoiceNumber ?? data.fileName ?? 'Invoice') : null);

  if (data) return <InvoiceView key={data.id} invoice={data} />;
  if (!error) return <DetailSkeleton label="Loading invoice" />;
  // A malformed id is refused with 400; to the reader it is the same as unknown.
  if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
    return (
      <div role="alert" className="space-y-2">
        <p className="font-medium">Invoice not found</p>
        <Link to="/invoices" className="text-primary hover:underline">
          Back to invoices
        </Link>
      </div>
    );
  }
  return <ErrorState error={error} onRetry={() => void refetch()} />;
}
