/** A vendor's totals, invoices and payments; currencies are never added up. */
import { useState } from 'react';
import { Link } from 'react-router';
import { Pagination } from '@/components/Pagination';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { StatusChip } from '@/components/app/StatusChip';
import { PaymentsTable } from '@/features/payments/PaymentsTable';
import type { VendorTotals } from '@/types/vendors';
import { formatDate, formatMoney } from '@/utils/format';
import { HISTORY_PAGE_SIZE, useVendorInvoices, useVendorPayments } from './api';

export function VendorTotalsCards({ totals, locale }: { totals: VendorTotals[]; locale: string }) {
  if (totals.length === 0) return <p className="text-muted-foreground">No invoice totals yet.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {totals.map((row) => (
        <Card key={row.currency}>
          <CardHeader>
            <CardTitle>{row.currency}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-1 text-sm tabular-nums">
              {(
                [
                  ['Invoiced', row.invoiced],
                  ['Paid', row.paid],
                  ['Outstanding', row.outstanding],
                ] as const
              ).map(([label, amount]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right">{formatMoney(amount, row.currency, locale)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function VendorInvoices({ vendorId, locale }: { vendorId: string; locale: string }) {
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useVendorInvoices(vendorId, page);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <LoadingState label="Loading invoice history" />;
  if (data.meta.total === 0) return <p className="text-muted-foreground">No invoices.</p>;
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invoice</TableHead>
            <TableHead>Date</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Payment</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.data.map((invoice) => (
            <TableRow key={invoice.id}>
              <TableCell>
                <Link to={`/invoices/${invoice.id}`} className="text-primary hover:underline">
                  {invoice.invoiceNumber ?? invoice.fileName ?? 'Invoice'}
                </Link>
              </TableCell>
              <TableCell>
                {invoice.invoiceDate ? formatDate(invoice.invoiceDate, locale) : '—'}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {invoice.totalAmount && invoice.currency
                  ? formatMoney(invoice.totalAmount, invoice.currency, locale)
                  : (invoice.totalAmount ?? '—')}
              </TableCell>
              <TableCell>
                <StatusChip status={invoice.displayStatus} />
              </TableCell>
              <TableCell>
                <StatusChip status={invoice.paymentStatus} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination
        page={page}
        pageSize={HISTORY_PAGE_SIZE}
        total={data.meta.total}
        onPage={setPage}
      />
    </>
  );
}

export function VendorPayments({ vendorId, locale }: { vendorId: string; locale: string }) {
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useVendorPayments(vendorId, page);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <LoadingState label="Loading payment history" />;
  if (data.meta.total === 0) return <p className="text-muted-foreground">No payments.</p>;
  return (
    <>
      <PaymentsTable payments={data.data} locale={locale} showVendor={false} />
      <Pagination
        page={page}
        pageSize={HISTORY_PAGE_SIZE}
        total={data.meta.total}
        onPage={setPage}
      />
    </>
  );
}
