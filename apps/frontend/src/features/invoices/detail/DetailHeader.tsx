import { Download, MoreHorizontal, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import { LifecycleStepper } from '@/components/app/LifecycleStepper';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DecisionActions } from '@/features/approvals/DecisionActions';
import { DecisionNotice } from '@/features/approvals/DecisionNotice';
import { useEmailIntake, useProfile } from '@/features/auth/auth-context';
import { RecordPaymentButton } from '@/features/payments/RecordPaymentButton';
import { SubmitButton } from '@/features/review/SubmitButton';
import { SubmitNotice } from '@/features/review/SubmitNotice';
import { VendorLinkControl } from '@/features/vendors/VendorLinkControl';
import type { InvoiceDetail } from '@/types/invoices';
import { enumLabel, formatDate, formatDateTime, formatMoney } from '@/utils/format';
import { useQueueInvoice } from '../api';
import { downloadInvoiceDocument } from '../download-document';
import { DuplicateBadge } from '../DuplicateBadge';
import { StatusChip } from '@/components/app/StatusChip';
import { InvoiceNeighbours } from './InvoiceNeighbours';
import { usePrimaryAction } from './use-primary-action';

/** Every status of the invoice, one disclosure away from the single stage shown in the header. */
function StatusDetails({ invoice }: { invoice: InvoiceDetail }) {
  const statuses = [
    ['Processing', invoice.processingStatus],
    ['Review', invoice.reviewStatus],
    ['Validation', invoice.validationStatus],
    ['Approval', invoice.approvalStatus],
    // Once approved, payment is shown beside the stage instead.
    ['Payment', invoice.approvalStatus === 'APPROVED' ? null : invoice.paymentStatus],
  ] as const;
  return (
    <details className="relative text-xs">
      <summary className="cursor-pointer rounded-md px-1 py-0.5 font-medium text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        Status details
      </summary>
      <ul
        aria-label="Invoice status"
        className="absolute top-full left-0 z-20 mt-1 w-56 space-y-1.5 rounded-lg border bg-popover p-3 shadow-md"
      >
        {statuses.map(
          ([name, status]) =>
            status && (
              <li key={name} className="flex items-center justify-between gap-2 text-muted-foreground">
                {name}
                <StatusChip status={status} />
              </li>
            ),
        )}
        <li className="empty:hidden">
          <DuplicateBadge duplicates={invoice.duplicates} />
        </li>
        {invoice.providerMode && (
          <li>
            <Badge variant="secondary">{enumLabel(invoice.providerMode)} extraction</Badge>
          </li>
        )}
        {invoice.isDemo && !invoice.document && (
          <li>
            <Badge variant="secondary">Demo seed record</Badge>
          </li>
        )}
      </ul>
    </details>
  );
}

/** Vendor · invoice number · date · total, from what the invoice has. */
function subtitle(invoice: InvoiceDetail, locale: string): string {
  const total =
    invoice.totalAmount !== null && invoice.currency
      ? formatMoney(invoice.totalAmount, invoice.currency, locale)
      : null;
  return [
    invoice.vendor?.name,
    // The title is the file name when there is one, so the number is shown here instead.
    invoice.fileName ? invoice.invoiceNumber : null,
    invoice.invoiceDate ? formatDate(invoice.invoiceDate, locale) : null,
    total,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Retry or start processing: the queue route this invoice accepts now. */
function QueueButton({ invoice, mode }: { invoice: InvoiceDetail; mode: 'retry' | 'process' }) {
  const queue = useQueueInvoice(invoice.id);
  return (
    <Button
      disabled={queue.isPending}
      onClick={() =>
        queue.mutate(mode, {
          onSuccess: () => toast.success('Queued for processing'),
          onError: (error) => toast.error(error.message),
        })
      }
    >
      <RotateCw aria-hidden />
      {mode === 'retry' ? 'Retry processing' : 'Process'}
    </Button>
  );
}

function MoreActions({ invoice }: { invoice: InvoiceDetail }) {
  if (!invoice.document) return null;
  const { fileName } = invoice.document;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="More actions">
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={() =>
            void downloadInvoiceDocument(invoice.id, fileName, invoice.invoiceNumber ?? fileName)
          }
        >
          <Download aria-hidden />
          Download document
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DetailHeader({ invoice }: { invoice: InvoiceDetail }) {
  const { organization } = useProfile();
  const emailIntake = useEmailIntake();
  const primary = usePrimaryAction(invoice);
  const line = subtitle(invoice, organization.locale);

  return (
    <>
      {/* Stays in view below the 3.5 rem top bar while the fields scroll. */}
      <div className="flex flex-wrap items-start justify-between gap-3 xl:sticky xl:top-14 xl:z-20 xl:-mx-6 xl:bg-surface xl:px-6 xl:py-2">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-2xl font-semibold break-all">
            {invoice.fileName ?? invoice.invoiceNumber ?? 'Invoice'}
          </h1>
          {line && <p className="text-sm text-muted-foreground">{line}</p>}
          {emailIntake && invoice.email && (
            <p className="text-sm break-all text-muted-foreground">
              Received by email from {invoice.email.sender} ·{' '}
              {invoice.email.subject || '(no subject)'} ·{' '}
              {formatDateTime(invoice.email.receivedAt, organization.locale)}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex flex-wrap items-center justify-end gap-2">
          <InvoiceNeighbours invoiceId={invoice.id} />
          {(primary === 'retry' || primary === 'process') && (
            <QueueButton invoice={invoice} mode={primary} />
          )}
          {primary === 'submit' && <SubmitButton invoice={invoice} />}
          <DecisionActions invoice={invoice} decide={primary === 'approve'} />
          {primary === 'record-payment' && <RecordPaymentButton invoice={invoice} />}
          <MoreActions invoice={invoice} />
          </div>
          <DecisionNotice invoice={invoice} decide={primary === 'approve'} />
          <SubmitNotice invoice={invoice} submit={primary === 'submit'} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusChip status={invoice.displayStatus} />
        {invoice.approvalStatus === 'APPROVED' && <StatusChip status={invoice.paymentStatus} />}
        <LifecycleStepper
          processing={invoice.processingStatus}
          review={invoice.reviewStatus}
          approval={invoice.approvalStatus}
          payment={invoice.paymentStatus}
        />
        <StatusDetails invoice={invoice} />
        <div className="sm:ml-auto">
          <VendorLinkControl invoice={invoice} />
        </div>
      </div>
    </>
  );
}
