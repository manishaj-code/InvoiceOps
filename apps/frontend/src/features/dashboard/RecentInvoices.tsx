import { Link } from 'react-router';
import { Money } from '@/components/app/Money';
import { ErrorState } from '@/components/QueryState';
import { Card } from '@/components/ui/card';
import { ListSkeleton } from '@/components/app/skeletons';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useProfile } from '@/features/auth/auth-context';
import { StatusChip } from '@/components/app/StatusChip';
import type { DashboardFilterValues } from '@/types/dashboard';
import { formatDate } from '@/utils/format';
import { useRecentInvoices } from './api';
import { invoicesHref } from './links';

/** The newest invoices under the dashboard's own filters; the heading link opens the full list. */
export function RecentInvoices({ filters }: { filters: DashboardFilterValues }) {
  const { organization } = useProfile();
  const recent = useRecentInvoices(filters, true);
  const viewAll = invoicesHref(filters) ?? '/invoices';

  return (
    <Card className="gap-3 py-4">
      <div className="flex items-center justify-between gap-2 px-4">
        <h2 className="font-semibold">Recent invoices</h2>
        <Link to={viewAll} className="text-sm font-medium text-primary hover:underline">
          View all
        </Link>
      </div>
      <div className="px-4">
        {recent.error && !recent.data ? (
          <ErrorState error={recent.error} onRetry={() => void recent.refetch()} />
        ) : !recent.data ? (
          <ListSkeleton label="Loading recent invoices" rows={4} />
        ) : recent.data.data.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">No invoices for these filters.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead className="hidden sm:table-cell">Vendor</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="hidden sm:table-cell">Stage</TableHead>
                <TableHead className="hidden sm:table-cell">Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recent.data.data.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell>
                    <Link
                      to={`/invoices/${invoice.id}`}
                      title={invoice.invoiceNumber ?? invoice.fileName ?? undefined}
                      className="block max-w-36 truncate font-medium hover:underline sm:max-w-none"
                    >
                      {invoice.invoiceNumber ?? invoice.fileName ?? 'Unnamed invoice'}
                    </Link>
                    <div className="mt-1 sm:hidden">
                      <StatusChip status={invoice.displayStatus} />
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{invoice.vendor?.name ?? '—'}</TableCell>
                  <TableCell className="text-right whitespace-normal">
                    <Money
                      value={invoice.totalAmount}
                      currency={invoice.currency}
                      locale={organization.locale}
                    />
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <StatusChip status={invoice.displayStatus} />
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {formatDate(invoice.createdAt.slice(0, 10), organization.locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </Card>
  );
}
