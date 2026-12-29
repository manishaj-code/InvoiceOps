import { Eye } from 'lucide-react';
import { Link } from 'react-router';
import { listState } from '@/features/invoices/detail/neighbours';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DuplicateBadge } from '@/features/invoices/DuplicateBadge';
import { StatusChip } from '@/components/app/StatusChip';
import type { QueueRow, ReviewQueue } from '@/types/approvals';
import { formatAmount, formatDate, formatDateTime, formatElapsed } from '@/utils/format';
import { QueueActions } from './QueueActions';

function amount(row: QueueRow, locale: string): string {
  if (row.totalAmount === null) return '—';
  return formatAmount(row.totalAmount, row.currency, locale);
}

export function QueueTable({
  queue,
  rows,
  locale,
  canDecide,
  onPreview,
}: {
  queue: ReviewQueue;
  rows: QueueRow[];
  locale: string;
  /** Quick Approve and Reject, for the approvers' queue only. */
  canDecide: boolean;
  onPreview: (row: QueueRow) => void;
}) {
  // Only submitted invoices have a submitter to show.
  const submitted = queue === 'approver';
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Invoice</TableHead>
          <TableHead>Vendor</TableHead>
          <TableHead>Invoice date</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead>Checks</TableHead>
          {submitted && <TableHead>Submitted by</TableHead>}
          <TableHead>Waiting</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const since = row.submittedAt ?? row.createdAt;
          return (
            <TableRow key={row.id}>
              <TableCell>
                <Link
                  to={`/invoices/${row.id}`}
                  state={listState(rows.map((item) => item.id))}
                  className="text-primary hover:underline"
                >
                  {row.invoiceNumber ?? row.fileName ?? 'Invoice'}
                </Link>
              </TableCell>
              <TableCell>{row.vendor?.name ?? '—'}</TableCell>
              <TableCell>{row.invoiceDate ? formatDate(row.invoiceDate, locale) : '—'}</TableCell>
              <TableCell className="text-right tabular-nums">{amount(row, locale)}</TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  {row.validationStatus && <StatusChip status={row.validationStatus} />}
                  {row.approvalStatus === 'REJECTED' && <StatusChip status="REJECTED" />}
                  <DuplicateBadge duplicates={row.duplicates} />
                </div>
              </TableCell>
              {submitted && <TableCell>{row.submittedBy?.name ?? '—'}</TableCell>}
              <TableCell title={formatDateTime(since, locale)}>{formatElapsed(since)}</TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Preview ${row.invoiceNumber ?? row.fileName ?? 'invoice'}`}
                    onClick={() => onPreview(row)}
                  >
                    <Eye aria-hidden />
                    Preview
                  </Button>
                  {canDecide && <QueueActions row={row} />}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
