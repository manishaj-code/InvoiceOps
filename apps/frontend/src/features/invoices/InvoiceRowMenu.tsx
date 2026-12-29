import { Download, ExternalLink, MoreHorizontal, RotateCw } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { InvoiceSummary } from '@/types/invoices';
import { useQueueInvoice } from './api';
import { downloadInvoiceDocument } from './download-document';
import { invoiceName, isRetryable } from './invoice-row';

/** Per-row actions: open, download the stored document, retry a failed run. */
export function InvoiceRowMenu({
  invoice,
  canRetry,
  linkState,
}: {
  invoice: InvoiceSummary;
  canRetry: boolean;
  linkState?: unknown;
}) {
  const queue = useQueueInvoice(invoice.id);
  const name = invoiceName(invoice);

  const download = () =>
    downloadInvoiceDocument(invoice.id, invoice.fileName ?? `${name}.pdf`, name);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${name}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to={`/invoices/${invoice.id}`} state={linkState}>
            <ExternalLink aria-hidden />
            Open
          </Link>
        </DropdownMenuItem>
        {invoice.fileName !== null && (
          <DropdownMenuItem onSelect={() => void download()}>
            <Download aria-hidden />
            Download document
          </DropdownMenuItem>
        )}
        {canRetry && isRetryable(invoice) && (
          <DropdownMenuItem onSelect={() => queue.mutate('retry')}>
            <RotateCw aria-hidden />
            Retry processing
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
