/** What has been applied to one invoice and what it still owes. */
import { Link } from 'react-router';
import { Callout } from '@/components/app/Callout';
import { FactList } from '@/components/app/FactList';
import { StatusChip } from '@/components/app/StatusChip';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { Progress } from '@/components/ui/progress';
import { usePermission } from '@/features/auth/auth-context';
import { apiCents } from '@/utils/money';
import { formatAmount, formatDate, formatDateTime } from '@/utils/format';
import { AdjustmentDialog } from './AdjustmentDialog';
import { useInvoicePayments } from './api';

export function InvoicePaymentsPanel({ invoiceId, locale }: { invoiceId: string; locale: string }) {
  const mayAdjust = usePermission('adjustment.write');
  const { data, error, refetch } = useInvoicePayments(invoiceId);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <LoadingState label="Loading payments" />;

  const money = (amount: string | null) =>
    amount === null ? '—' : formatAmount(amount, data.currency, locale);
  const total = data.total === null ? 0n : apiCents(data.total);

  return (
    <div className="space-y-4 text-sm">
      <FactList
        columns={2}
        label="Settlement"
        facts={[
          { label: 'Invoice total', value: money(data.total) },
          { label: 'Paid', value: money(data.allocated) },
          { label: 'Adjustments', value: money(data.adjusted) },
          { label: 'Outstanding', value: <strong>{money(data.outstanding)}</strong> },
        ]}
      />
      {total > 0n && (
        <Progress
          label="Share of the invoice paid"
          // Hundredths fit a double exactly up to 2^53; this only draws the bar.
          value={Number(apiCents(data.allocated))}
          max={Number(total)}
        />
      )}
      {!data.payable && (
        <Callout tone="warning">
          Payments cannot be applied: the invoice {data.notPayableReason}.
        </Callout>
      )}
      {data.allocations.length === 0 ? (
        <p className="text-muted-foreground">No payments applied.</p>
      ) : (
        <ul aria-label="Applied payments" className="space-y-1">
          {data.allocations.map((allocation) => (
            <li
              key={allocation.id}
              className={
                allocation.reversedAt
                  ? 'flex flex-wrap items-center gap-x-1 text-muted-foreground line-through'
                  : 'flex flex-wrap items-center gap-x-1'
              }
            >
              <Link
                to={`/payments/${allocation.paymentId}`}
                className="text-primary hover:underline"
              >
                {allocation.payment.paymentNumber}
              </Link>{' '}
              · {formatDate(allocation.payment.paymentDate, locale)} · {money(allocation.amount)}
              {allocation.isOverpaymentCredit && ' · overpayment credit'}
              {allocation.reversedAt && ` · reversed: ${allocation.reversalReason}`}
            </li>
          ))}
        </ul>
      )}
      {data.allocations.some((a) => a.isOverpaymentCredit && !a.reversedAt) && (
        <StatusChip tone="warning" label="Includes an overpayment credit" />
      )}
      {data.adjustments.length > 0 && (
        <ul aria-label="Adjustments" className="space-y-1">
          {data.adjustments.map((row) => (
            <li key={row.id}>
              {money(row.amount)} · {row.reason} · {row.createdBy?.name ?? '—'},{' '}
              {formatDateTime(row.createdAt, locale)}
            </li>
          ))}
        </ul>
      )}
      {mayAdjust && data.payable && <AdjustmentDialog invoiceId={invoiceId} />}
    </div>
  );
}
