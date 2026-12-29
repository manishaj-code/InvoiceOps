/**
 * What an approver decides on (docs/ui-ux-redesign/06 S6, layout 6b): the invoice's key
 * values, who submitted it and what the checks found. Read-only; the decision itself sits in
 * the page header.
 */
import { DuplicateBadge } from '@/features/invoices/DuplicateBadge';
import { StatusChip } from '@/components/app/StatusChip';
import type { Extraction } from '@/types/extraction';
import type { InvoiceDetail } from '@/types/invoices';
import { enumLabel, formatAmount, formatDate, formatDateTime } from '@/utils/format';
import { useInvoiceActivity } from '../api';

const money = (value: string | null | undefined, currency: string | null, locale: string) =>
  value ? formatAmount(value, currency, locale) : null;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium break-words">{children ?? '—'}</dd>
    </div>
  );
}

export function DecisionSummary({
  invoice,
  extraction,
  locale,
  submission,
}: {
  invoice: InvoiceDetail;
  extraction: Extraction | undefined;
  locale: string;
  /** What the caller already knows, for a record whose activity has no submission entry. */
  submission?: { name: string | null; at: string | null };
}) {
  const { data: activity } = useInvoiceActivity(invoice.id, invoice.processingStatus);
  // The newest submission: a rejected invoice can be submitted again.
  const submitted = activity?.find((item) => item.source === 'APPROVAL' && item.action === 'SUBMITTED');
  const submittedBy = submitted
    ? { name: submitted.actor?.name ?? null, at: submitted.createdAt }
    : submission;
  const tax = extraction?.fields.find((field) => field.fieldKey === 'amount.taxTotal')?.currentValue;
  const provider = invoice.providerMode ? `${enumLabel(invoice.providerMode)} extraction` : null;

  return (
    <section aria-label="Invoice summary" className="rounded-lg border bg-card p-3">
      <h2 className="text-sm font-semibold">Invoice summary</h2>
      <dl className="divide-y">
        <Row label="Vendor">{invoice.vendor?.name}</Row>
        <Row label="Invoice number">{invoice.invoiceNumber}</Row>
        <Row label="Invoice date">
          {invoice.invoiceDate ? formatDate(invoice.invoiceDate, locale) : null}
        </Row>
        <Row label="Due date">{invoice.dueDate ? formatDate(invoice.dueDate, locale) : null}</Row>
        <Row label="Total">{money(invoice.totalAmount, invoice.currency, locale)}</Row>
        <Row label="Tax">{money(tax, invoice.currency, locale)}</Row>
        <Row label="Currency">{invoice.currency}</Row>
        <Row label="Submitted by">
          {submittedBy
            ? [
                submittedBy.name ?? 'Unknown',
                submittedBy.at && formatDateTime(submittedBy.at, locale),
              ]
                .filter(Boolean)
                .join(' · ')
            : null}
        </Row>
        <Row label="Validation">
          {invoice.validationStatus ? <StatusChip status={invoice.validationStatus} /> : null}
        </Row>
        <Row label="Duplicates">
          <DuplicateBadge duplicates={invoice.duplicates} />
          {invoice.duplicates.pending + invoice.duplicates.confirmed + invoice.duplicates.copies ===
            0 && 'None found'}
        </Row>
        <Row label="Extraction">{provider}</Row>
      </dl>
    </section>
  );
}
