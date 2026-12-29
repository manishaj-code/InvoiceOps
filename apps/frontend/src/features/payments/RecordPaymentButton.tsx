/** Offered only for an approved invoice that still owes something (docs/19). */
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/features/auth/auth-context';
import type { InvoiceDetail } from '@/types/invoices';
import { apiCents } from '@/utils/money';
import { useInvoicePayments } from './api';

/** True when the approved invoice is payable and has an outstanding balance. */
export function useInvoicePayable(invoice: InvoiceDetail): boolean {
  const mayPay = usePermission('payment.write');
  const { data } = useInvoicePayments(invoice.id, mayPay && invoice.approvalStatus === 'APPROVED');
  return Boolean(data?.payable && data.outstanding && apiCents(data.outstanding) > 0n);
}

export function RecordPaymentButton({ invoice }: { invoice: InvoiceDetail }) {
  return (
    <Button asChild>
      <Link to={`/payments/new?invoiceId=${invoice.id}`}>Record payment</Link>
    </Button>
  );
}
