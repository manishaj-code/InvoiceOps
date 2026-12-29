/** Why submitting is unavailable, shown under the header's actions and as the button's tooltip. */
import type { InvoiceDetail } from '@/types/invoices';

/** Null when the invoice may be submitted. The server also re-runs the checks. */
export const submitBlocker = (invoice: Pick<InvoiceDetail, 'validationStatus'>): string | null =>
  invoice.validationStatus === 'INVALID' ? 'Fix the validation errors before submitting.' : null;

export function SubmitNotice({ invoice, submit }: { invoice: InvoiceDetail; submit: boolean }) {
  const reason = submit ? submitBlocker(invoice) : null;
  return reason ? <p className="text-right text-xs text-muted-foreground">{reason}</p> : null;
}
