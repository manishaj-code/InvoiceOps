import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Callout } from '@/components/app/Callout';
import type { UploadSummary as Summary } from './upload-summary';

/** One line of counts once every file has an outcome, with the next steps. */
export function UploadSummary({ summary }: { summary: Summary }) {
  const parts = [
    `${summary.uploaded} uploaded`,
    `${summary.duplicates} possible ${summary.duplicates === 1 ? 'duplicate' : 'duplicates'}`,
    `${summary.rejected} rejected`,
    ...(summary.failed > 0 ? [`${summary.failed} failed`] : []),
  ];
  const stored = summary.uploaded + summary.duplicates > 0;
  return (
    <Callout tone={summary.rejected + summary.failed > 0 ? 'warning' : 'success'} title="Upload finished">
      <p>{parts.join(' · ')}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link to="/invoices">View in invoices</Link>
        </Button>
        {stored && summary.firstInvoiceId && (
          <Button asChild size="sm" variant="outline">
            <Link to={`/invoices/${summary.firstInvoiceId}`}>Open first invoice</Link>
          </Button>
        )}
      </div>
    </Callout>
  );
}
