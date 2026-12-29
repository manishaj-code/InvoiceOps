/** A blank payment, or one prefilled for the invoice named in `?invoiceId=`. */
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState } from '@/components/QueryState';
import { FormSkeleton } from '@/components/app/skeletons';
import { useProfile } from '@/features/auth/auth-context';
import { useInvoice } from '@/features/invoices/api';
import type { InvoiceDetail } from '@/types/invoices';
import type { InvoicePayments } from '@/types/payments';
import { apiCents } from '@/utils/money';
import { useInvoicePayments } from './api';
import { PaymentForm, type PaymentDefaults } from './PaymentForm';

const BLANK: PaymentDefaults = {
  vendor: null,
  currency: '',
  amount: '',
  rows: [],
};

function forInvoice(invoice: InvoiceDetail, settlement: InvoicePayments): PaymentDefaults {
  const owed = settlement.outstanding;
  const amount = owed && apiCents(owed) > 0n ? owed : '';
  return {
    vendor: invoice.vendor ? { ...invoice.vendor, currency: invoice.currency } : null,
    currency: invoice.currency ?? '',
    amount,
    // Choosing a vendor clears the rows, so only a known vendor is prefilled.
    rows: invoice.vendor && amount ? [{ key: 0, invoiceId: invoice.id, amount }] : [],
    invoice,
  };
}

function PrefilledForm({ invoiceId, locale }: { invoiceId: string; locale: string }) {
  const invoice = useInvoice(invoiceId);
  const settlement = useInvoicePayments(invoiceId);
  const error = invoice.error ?? settlement.error;

  if (invoice.data && settlement.data) {
    if (!settlement.data.payable) {
      return (
        <p role="alert">
          This invoice {settlement.data.notPayableReason}.{' '}
          <Link to={`/invoices/${invoiceId}`} className="text-primary hover:underline">
            Back to the invoice
          </Link>
        </p>
      );
    }
    return <PaymentForm defaults={forInvoice(invoice.data, settlement.data)} locale={locale} />;
  }
  if (error) {
    return (
      <ErrorState
        error={error}
        onRetry={() => void Promise.all([invoice.refetch(), settlement.refetch()])}
      />
    );
  }
  return <FormSkeleton label="Loading invoice" sections={2} />;
}

export function PaymentCreatePage() {
  const { organization } = useProfile();
  const [search] = useSearchParams();
  const invoiceId = search.get('invoiceId');

  return (
    <div className="space-y-4">
      <PageHeader title="Record payment" />
      {invoiceId ? (
        <PrefilledForm key={invoiceId} invoiceId={invoiceId} locale={organization.locale} />
      ) : (
        <PaymentForm defaults={BLANK} locale={organization.locale} />
      )}
    </div>
  );
}
