/** The confirmation shared by every place an invoice is decided: the invoice page and the queue. */
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { InvoiceSummary } from '@/types/invoices';
import { formatMoney } from '@/utils/format';
import type { DecisionKind } from './api';

export const DECISION_COPY = {
  approve: {
    title: 'Approve',
    description: 'The invoice becomes payable. Its payment status does not change.',
    confirmLabel: 'Approve',
    reason: 'optional',
    done: 'Invoice approved',
  },
  reject: {
    title: 'Reject',
    description: 'The invoice goes back for correction and can then be submitted again.',
    confirmLabel: 'Reject',
    reason: 'required',
    done: 'Invoice rejected',
  },
  reopen: {
    title: 'Reopen',
    description: 'The approval is withdrawn so that the invoice can be corrected.',
    confirmLabel: 'Reopen',
    reason: 'required',
    done: 'Invoice reopened',
  },
} as const;

/** What is being decided, so the dialog names it: `INV-1042` and `Vendor · total`. */
export interface DecisionSubject {
  label: string;
  detail?: string;
}

/** The invoice as the dialog names it: number (or file name), then vendor and total when known. */
export function decisionSubject(invoice: InvoiceSummary, locale: string): DecisionSubject {
  const total =
    invoice.totalAmount !== null && invoice.currency
      ? formatMoney(invoice.totalAmount, invoice.currency, locale)
      : null;
  return {
    label: invoice.invoiceNumber ?? invoice.fileName ?? 'invoice',
    detail: [invoice.vendor?.name, total].filter(Boolean).join(' · ') || undefined,
  };
}

export function DecisionDialog({
  kind,
  subject,
  pending,
  onConfirm,
  onClose,
}: {
  kind: DecisionKind;
  subject?: DecisionSubject;
  pending: boolean;
  onConfirm: (comment: string) => void;
  onClose: () => void;
}) {
  const copy = DECISION_COPY[kind];
  return (
    <ConfirmDialog
      open
      title={`${copy.title} ${subject?.label ?? 'invoice'}${subject ? '?' : ''}`}
      description={subject?.detail ? `${subject.detail}. ${copy.description}` : copy.description}
      confirmLabel={copy.confirmLabel}
      reasonRequired={copy.reason === 'required'}
      reasonOptional={copy.reason === 'optional'}
      reasonLabel={copy.reason === 'required' ? 'Reason' : 'Comment (optional)'}
      reasonHint={copy.reason === 'required' ? 'A comment is required before you can confirm.' : undefined}
      pending={pending}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
