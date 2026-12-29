import { Link } from 'react-router';
import { StatusChip } from '@/components/app/StatusChip';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { PaymentDetail } from '@/types/payments';
import { formatDateTime, formatMoney } from '@/utils/format';

export type Allocation = PaymentDetail['allocations'][number];

/** What this payment has been applied to; reversed rows stay visible with their reason. */
export function PaymentAllocations({
  payment,
  locale,
  onReverse,
}: {
  payment: PaymentDetail;
  locale: string;
  onReverse: ((allocation: Allocation) => void) | null;
}) {
  if (payment.allocations.length === 0) {
    return <p className="text-muted-foreground">Not applied to any invoice.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Invoice</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Applied by</TableHead>
          <TableHead>State</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {payment.allocations.map((allocation) => {
          const number = allocation.invoice.invoiceNumber ?? 'Invoice';
          return (
            <TableRow key={allocation.id}>
              <TableCell>
                <Link
                  to={`/invoices/${allocation.invoiceId}`}
                  className="text-primary hover:underline"
                >
                  {number}
                </Link>
                {allocation.isOverpaymentCredit && ' (overpayment credit)'}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatMoney(allocation.amount, payment.currency, locale)}
              </TableCell>
              <TableCell>
                {allocation.createdBy?.name ?? '—'}, {formatDateTime(allocation.createdAt, locale)}
              </TableCell>
              <TableCell className="whitespace-normal">
                {allocation.reversedAt ? (
                  <span className="space-y-1">
                    <StatusChip tone="neutral" label="Reversed" />{' '}
                    <span className="text-muted-foreground">
                      Reversed by {allocation.reversedBy?.name ?? 'someone'}:{' '}
                      {allocation.reversalReason}
                    </span>
                  </span>
                ) : (
                  <StatusChip tone="success" label="Applied" />
                )}
              </TableCell>
              <TableCell className="text-right">
                {onReverse && !allocation.reversedAt && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Reverse allocation to ${number}`}
                    onClick={() => onReverse(allocation)}
                  >
                    Reverse
                  </Button>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
