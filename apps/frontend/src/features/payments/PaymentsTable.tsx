import { Link } from 'react-router';
import { StatusChip } from '@/components/app/StatusChip';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { PaymentSummary } from '@/types/payments';
import { enumLabel, formatDate, formatMoney } from '@/utils/format';
import { apiCents } from '@/utils/money';

/** Money still to be applied to invoices, flagged only when there is some. */
export function UnallocatedAmount({
  payment,
  locale,
}: {
  payment: PaymentSummary;
  locale: string;
}) {
  const text = formatMoney(payment.unallocatedAmount, payment.currency, locale);
  return apiCents(payment.unallocatedAmount) > 0n ? (
    <StatusChip tone="warning" label={`${text} unallocated`} />
  ) : (
    <span className="text-muted-foreground">{text}</span>
  );
}

/** How much of a payment has been applied; the figures come from the API, not recomputed. */
export function AllocationProgress({
  payment,
  locale,
}: {
  payment: PaymentSummary;
  locale: string;
}) {
  const total = apiCents(payment.amount);
  const applied = apiCents(payment.allocatedAmount);
  return (
    <div className="min-w-32 space-y-1">
      <Progress
        label={`${payment.paymentNumber}: allocated`}
        // Whole hundredths of a payment fit a double exactly up to 2^53; this only draws the bar.
        value={Number(applied)}
        max={Number(total)}
      />
      <p className="text-xs text-muted-foreground tabular-nums">
        {formatMoney(payment.allocatedAmount, payment.currency, locale)} applied
      </p>
    </div>
  );
}

export function PaymentsTable({
  payments,
  locale,
  showVendor = true,
}: {
  payments: PaymentSummary[];
  locale: string;
  showVendor?: boolean;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Payment</TableHead>
          {showVendor && <TableHead>Vendor</TableHead>}
          <TableHead>Method and reference</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Allocation</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Reconciliation</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {payments.map((payment) => (
          <TableRow key={payment.id}>
            <TableCell>
              <Link to={`/payments/${payment.id}`} className="text-primary hover:underline">
                {payment.paymentNumber}
              </Link>
              <p className="text-xs text-muted-foreground">
                {formatDate(payment.paymentDate, locale)}
              </p>
            </TableCell>
            {showVendor && (
              <TableCell className="min-w-36 whitespace-normal">
                {payment.vendor?.name ?? '\u2014'}
              </TableCell>
            )}
            <TableCell>
              {enumLabel(payment.method)}
              {payment.reference && (
                <p className="text-xs text-muted-foreground">{payment.reference}</p>
              )}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatMoney(payment.amount, payment.currency, locale)}
            </TableCell>
            <TableCell>
              <AllocationProgress payment={payment} locale={locale} />
              {apiCents(payment.unallocatedAmount) > 0n && (
                <div className="mt-1">
                  <UnallocatedAmount payment={payment} locale={locale} />
                </div>
              )}
            </TableCell>
            <TableCell>
              {/* VOID keeps the tone the shared map gives it; only RECORDED is set here. */}
              <StatusChip
                status={payment.status}
                tone={payment.status === 'RECORDED' ? 'success' : undefined}
              />
            </TableCell>
            <TableCell>
              {payment.status === 'VOID' ? (
                <span className="text-muted-foreground">{'\u2014'}</span>
              ) : (
                <StatusChip status={payment.reconciliationStatus} />
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
