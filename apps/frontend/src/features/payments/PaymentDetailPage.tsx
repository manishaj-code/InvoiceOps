import { useBreadcrumbLabel } from '@/layouts/breadcrumb-label';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { FactList, type Fact } from '@/components/app/FactList';
import { SectionCard } from '@/components/app/SectionCard';
import { StatusChip } from '@/components/app/StatusChip';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState } from '@/components/QueryState';
import { DetailSkeleton } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import type { PaymentDetail } from '@/types/payments';
import { enumLabel, formatDate, formatMoney } from '@/utils/format';
import { apiCents } from '@/utils/money';
import { AllocateSection } from './AllocateSection';
import { usePayment, useReverseAllocation, useVoidPayment } from './api';
import { PaymentActivity } from './PaymentActivity';
import { PaymentAllocations,type Allocation } from './PaymentAllocations';

function PaymentView({ payment }: { payment: PaymentDetail }) {
  const { organization } = useProfile();
  const { locale } = organization;
  const mayWrite = usePermission('payment.write');
  const mayReverse = usePermission('payment.reverse');
  const reverse = useReverseAllocation(payment.id);
  const voidPayment = useVoidPayment(payment.id);
  const [reversing, setReversing] = useState<Allocation | null>(null);
  const [voiding, setVoiding] = useState(false);

  const recorded = payment.status === 'RECORDED';
  const money = (amount: string) => formatMoney(amount, payment.currency, locale);
  const voidBlocker = payment.allocations.some((a) => !a.reversedAt)
    ? 'Reverse the allocations before voiding the payment.'
    : payment.matches.some((m) => m.status === 'CONFIRMED')
      ? 'Reverse the bank match before voiding the payment.'
      : null;

  const facts: Fact[] = [
    { label: 'Amount', value: money(payment.amount) },
    { label: 'Allocated', value: money(payment.allocatedAmount) },
    { label: 'Unallocated', value: money(payment.unallocatedAmount) },
    { label: 'Payment date', value: formatDate(payment.paymentDate, locale) },
    { label: 'Method', value: enumLabel(payment.method) },
    { label: 'Reference', value: payment.reference ?? '—' },
    { label: 'Bank transaction reference', value: payment.bankTxnRef ?? '—' },
    { label: 'Recorded by', value: payment.createdBy?.name ?? '—' },
    { label: 'Notes', value: payment.notes ?? '—' },
  ];

  return (
    <div className="space-y-4">
      <Link to="/payments" className="text-sm text-primary hover:underline">
        Back to payments
      </Link>
      <PageHeader title={payment.paymentNumber}>
        {recorded && mayReverse && (
          <Button
            variant="outline"
            disabled={voidBlocker !== null}
            onClick={() => setVoiding(true)}
          >
            Void payment
          </Button>
        )}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <StatusChip status={payment.status} tone={recorded ? 'success' : undefined} />
        {payment.vendor && (
          <Link to={`/vendors/${payment.vendor.id}`} className="text-primary hover:underline">
            {payment.vendor.name}
          </Link>
        )}
        {recorded && mayReverse && voidBlocker && (
          <span className="text-muted-foreground">{voidBlocker}</span>
        )}
      </div>
      <FactList facts={facts} label="Payment details" />
      <SectionCard title="Allocations">
        <PaymentAllocations
          payment={payment}
          locale={locale}
          onReverse={mayReverse ? setReversing : null}
        />
      </SectionCard>
      {recorded && mayWrite && payment.vendor && apiCents(payment.unallocatedAmount) > 0n && (
        <SectionCard title="Apply the unallocated amount">
          <AllocateSection payment={payment} vendorId={payment.vendor.id} locale={locale} />
        </SectionCard>
      )}
      {payment.matches.length > 0 && (
        <SectionCard title="Bank matches">
          <ul className="space-y-1">
            {payment.matches.map((match) => (
              <li key={match.id}>
                {formatDate(match.transaction.txnDate, locale)} ·{' '}
                {match.transaction.description ?? match.transaction.reference ?? 'Transaction'} ·{' '}
                {money(match.transaction.signedAmount)} · {enumLabel(match.status)}
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      <SectionCard title="Activity">
        <PaymentActivity activity={payment.activity} locale={locale} />
      </SectionCard>
      <ConfirmDialog
        open={reversing !== null}
        title="Reverse allocation"
        description={
          reversing &&
          `${money(reversing.amount)} goes back to unallocated and the invoice owes it again.`
        }
        confirmLabel="Reverse allocation"
        reasonRequired
        pending={reverse.isPending}
        onClose={() => setReversing(null)}
        onConfirm={(reason) =>
          reversing &&
          reverse.mutate(
            { allocationId: reversing.id, reason },
            {
              onSuccess: () => toast.success('Allocation reversed'),
              onSettled: () => setReversing(null),
            },
          )
        }
      />
      <ConfirmDialog
        open={voiding}
        title="Void payment"
        description="The payment stays in the history but no longer counts. This cannot be undone."
        confirmLabel="Void this payment"
        reasonRequired
        pending={voidPayment.isPending}
        onClose={() => setVoiding(false)}
        onConfirm={(reason) =>
          voidPayment.mutate(reason, {
            onSuccess: () => toast.success('Payment voided'),
            onSettled: () => setVoiding(false),
          })
        }
      />
    </div>
  );
}

export function PaymentDetailPage() {
  const { paymentId = '' } = useParams();
  const { data, error, refetch } = usePayment(paymentId);
  useBreadcrumbLabel(data?.paymentNumber);

  if (data) return <PaymentView key={data.id} payment={data} />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <DetailSkeleton label="Loading payment" />;
}
