/**
 * The one primary action the invoice header offers for the invoice's state
 * (docs/ui-ux-redesign/06 S6). Pure, so every state can be tested in a table.
 */
import type { InvoiceDetail } from '@/types/invoices';

export type PrimaryAction = 'retry' | 'process' | 'submit' | 'approve' | 'record-payment';

export interface ActionCapabilities {
  process: boolean;
  submit: boolean;
  approve: boolean;
  pay: boolean;
}

type Subject = Pick<InvoiceDetail, 'document' | 'processingStatus' | 'reviewStatus' | 'approvalStatus'>;

/**
 * `payable` is true when the approved invoice still has an outstanding balance
 * (from the invoice's payments, not the invoice row).
 */
export function primaryAction(
  invoice: Subject,
  can: ActionCapabilities,
  payable: boolean,
): PrimaryAction | null {
  const { processingStatus, approvalStatus, reviewStatus } = invoice;
  if (processingStatus === 'FAILED') return invoice.document && can.process ? 'retry' : null;
  if (processingStatus === 'UPLOADED') return invoice.document && can.process ? 'process' : null;
  if (processingStatus !== 'SUCCEEDED') return null;

  if (approvalStatus === 'APPROVED') return can.pay && payable ? 'record-payment' : null;
  if (can.submit && reviewStatus === 'NEEDS_REVIEW') return 'submit';
  return can.approve ? 'approve' : null;
}
