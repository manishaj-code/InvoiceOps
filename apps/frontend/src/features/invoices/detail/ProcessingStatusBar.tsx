/**
 * A slim summary of processing once it has succeeded; the full stage timeline
 * (`ProcessingPanel`) opens on request and stays open while the run is not finished.
 */
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { cn } from 'cn';
import type { InvoiceDetail } from '@/types/invoices';
import { formatDateTime } from '@/utils/format';
import { useInvoiceJob } from '../api';
import { providerLabel } from '../../extraction/presentation';
import { ProcessingPanel } from './ProcessingPanel';

export function ProcessingStatusBar({
  invoice,
  locale,
  modeStated = false,
}: {
  invoice: InvoiceDetail;
  locale: string;
  /** True where the screen already says how the document was processed. */
  modeStated?: boolean;
}) {
  const { data } = useInvoiceJob(invoice.id);
  const [open, setOpen] = useState(false);
  const job = data?.latest;

  // Until it succeeds (or when there is nothing to summarise) the timeline is the status.
  if (invoice.processingStatus !== 'SUCCEEDED' || !job) {
    return <ProcessingPanel invoiceId={invoice.id} locale={locale} />;
  }

  const mode = providerLabel(job.providerMode);
  return (
    <section aria-label="Processing summary" className="rounded-lg border bg-card text-sm">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="min-w-0 flex-1">
          Processed {formatDateTime(job.updatedAt, locale)}
          {!modeStated && ` · ${mode}`}
        </span>
        <span className="text-xs text-muted-foreground">{open ? 'Hide details' : 'Details'}</span>
        <ChevronDown
          aria-hidden
          className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div className="border-t p-2">
          <ProcessingPanel invoiceId={invoice.id} locale={locale} />
        </div>
      )}
    </section>
  );
}
