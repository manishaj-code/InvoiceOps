import { usePermission } from '@/features/auth/auth-context';
import { useInvoicePayable } from '@/features/payments/RecordPaymentButton';
import type { InvoiceDetail } from '@/types/invoices';
import { primaryAction, type PrimaryAction } from './primary-action';

/** The invoice's primary action for the signed-in user (see `primaryAction`). */
export function usePrimaryAction(invoice: InvoiceDetail): PrimaryAction | null {
  const process = usePermission('invoice.process');
  const submit = usePermission('invoice.submit');
  const approve = usePermission('invoice.approve');
  const pay = usePermission('payment.write');
  const payable = useInvoicePayable(invoice);
  return primaryAction(invoice, { process, submit, approve, pay }, payable);
}
