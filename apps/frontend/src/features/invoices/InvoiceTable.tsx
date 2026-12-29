import { ArrowDown, ArrowUp } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { StatusChip } from '@/components/app/StatusChip';
import { useEmailIntake } from '@/features/auth/auth-context';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { InvoiceSummary } from '@/types/invoices';
import { formatDate } from '@/utils/format';
import { DuplicateBadge } from './DuplicateBadge';
import { listState } from './detail/neighbours';
import { InvoiceRowMenu } from './InvoiceRowMenu';
import {
  formatAdded,
  invoiceName,
  invoiceTotal,
  isOverdue,
  isRetryable,
  OPTIONAL_COLUMNS,
  type OptionalColumn,
} from './invoice-row';
import type { SortField } from './list-params';

export interface Selection {
  selected: ReadonlySet<string>;
  toggle: (ids: string[], checked: boolean) => void;
}

function SortButton({
  label,
  field,
  sort,
  onSort,
}: {
  label: string;
  field: SortField;
  sort: string;
  onSort: (sort: string) => void;
}) {
  const [sortField, direction] = sort.split(':');
  const active = field === sortField;
  const Arrow = direction === 'asc' ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 font-medium hover:underline"
      onClick={() => onSort(`${field}:${active && direction === 'asc' ? 'desc' : 'asc'}`)}
    >
      {label}
      {active && <Arrow aria-hidden className="size-3" />}
    </button>
  );
}

export function InvoiceTable({
  invoices,
  locale,
  today,
  sort,
  onSort,
  columns,
  canRetry,
  selection,
}: {
  invoices: InvoiceSummary[];
  locale: string;
  /** ISO date used to tell whether a due date has passed. */
  today: string;
  sort: string;
  onSort: (sort: string) => void;
  columns: ReadonlySet<OptionalColumn>;
  canRetry: boolean;
  /** Omitted when the user may not retry. */
  selection?: Selection;
}) {
  const navigate = useNavigate();
  const emailIntake = useEmailIntake();
  const { search } = useLocation();
  // Carried to the detail page so it can step to the previous and next invoice.
  const state = listState(invoices.map((invoice) => invoice.id), search);
  const [sortField, direction] = sort.split(':');
  const ariaSort = (...fields: SortField[]) =>
    fields.includes(sortField as SortField)
      ? direction === 'asc'
        ? ('ascending' as const)
        : ('descending' as const)
      : undefined;
  const retryable = invoices.filter(isRetryable).map((invoice) => invoice.id);
  const allSelected =
    retryable.length > 0 && retryable.every((id) => selection?.selected.has(id));
  const day = (value: string | null) => (value ? formatDate(value, locale) : '—');
  const sortButton = (label: string, field: SortField) => (
    <SortButton label={label} field={field} sort={sort} onSort={onSort} />
  );

  const openRow = (event: MouseEvent, id: string) => {
    // Links, buttons and checkboxes inside the row keep their own behaviour.
    if (!(event.target as HTMLElement).closest('a, input, label, button')) {
      void navigate(`/invoices/${id}`, { state });
    }
  };

  const optionalHeads: Record<OptionalColumn, ReactNode> = {
    processing: 'Processing',
    review: 'Review',
    approval: 'Approval',
  };

  return (
    <Table className="max-md:block">
      <TableHeader className="max-md:hidden">
        <TableRow>
          {selection && (
            <TableHead className="w-8">
              <input
                type="checkbox"
                aria-label="Select all failed invoices on this page"
                checked={allSelected}
                disabled={retryable.length === 0}
                onChange={(event) => selection.toggle(retryable, event.target.checked)}
              />
            </TableHead>
          )}
          <TableHead aria-sort={ariaSort('invoiceNumber')}>
            {sortButton('Invoice', 'invoiceNumber')}
          </TableHead>
          <TableHead aria-sort={ariaSort('vendorName')}>{sortButton('Vendor', 'vendorName')}</TableHead>
          <TableHead aria-sort={ariaSort('invoiceDate', 'dueDate')}>
            <span className="inline-flex gap-3">
              {sortButton('Invoice date', 'invoiceDate')}
              {sortButton('Due date', 'dueDate')}
            </span>
          </TableHead>
          <TableHead className="text-right" aria-sort={ariaSort('totalAmount')}>
            {sortButton('Total', 'totalAmount')}
          </TableHead>
          <TableHead>Stage</TableHead>
          {OPTIONAL_COLUMNS.filter(([key]) => columns.has(key)).map(([key]) => (
            <TableHead key={key}>{optionalHeads[key]}</TableHead>
          ))}
          <TableHead>Payment</TableHead>
          <TableHead>Reconciliation</TableHead>
          <TableHead aria-sort={ariaSort('createdAt')}>{sortButton('Added', 'createdAt')}</TableHead>
          <TableHead className="w-10">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="max-md:block">
        {invoices.map((invoice) => {
          const overdue = isOverdue(invoice, today);
          const optionalCells: Record<OptionalColumn, string> = {
            processing: invoice.processingStatus,
            review: invoice.reviewStatus,
            approval: invoice.approvalStatus,
          };
          return (
            <TableRow
              key={invoice.id}
              className="cursor-pointer max-md:mb-2 max-md:grid max-md:grid-cols-2 max-md:gap-1 max-md:rounded-lg max-md:border max-md:p-3"
              onClick={(event) => openRow(event, invoice.id)}
            >
              {selection && (
                <TableCell className="max-md:col-span-2 max-md:p-0 max-md:empty:hidden">
                  {isRetryable(invoice) && (
                    <input
                      type="checkbox"
                      aria-label={`Select ${invoiceName(invoice)}`}
                      checked={selection.selected.has(invoice.id)}
                      onChange={(event) => selection.toggle([invoice.id], event.target.checked)}
                    />
                  )}
                </TableCell>
              )}
              <TableCell className="max-md:p-0 max-md:whitespace-normal">
                <Link
                  className="font-medium hover:underline"
                  to={`/invoices/${invoice.id}`}
                  state={state}
                >
                  {invoiceName(invoice)}
                </Link>
                {invoice.invoiceNumber !== null && invoice.fileName !== null && (
                  <div className="max-w-56 truncate text-xs text-muted-foreground max-md:hidden">
                    {invoice.fileName}
                  </div>
                )}
                <div className="flex flex-wrap gap-1">
                  <DuplicateBadge duplicates={invoice.duplicates} />
                  {emailIntake && invoice.source === 'EMAIL' && (
                    <span title={invoice.email ? `From ${invoice.email.sender}` : undefined}>
                      <StatusChip label="Email" tone="info" />
                    </span>
                  )}
                  {invoice.isDemo && invoice.fileName === null && (
                    <StatusChip label="Demo seed record" tone="neutral" />
                  )}
                </div>
              </TableCell>
              <TableCell className="max-md:p-0 max-md:text-right max-md:whitespace-normal">
                {invoice.vendor?.name ?? '—'}
              </TableCell>
              <TableCell className="max-md:p-0">
                <div>{day(invoice.invoiceDate)}</div>
                {invoice.dueDate && (
                  <div
                    className={`text-xs ${overdue ? 'font-medium text-danger-ink' : 'text-muted-foreground'}`}
                  >
                    Due {day(invoice.dueDate)}
                    {overdue && ' (overdue)'}
                  </div>
                )}
              </TableCell>
              <TableCell className="text-right whitespace-normal tabular-nums max-md:p-0">
                <span className="inline-block max-w-28 max-md:max-w-none">{invoiceTotal(invoice, locale)}</span>
              </TableCell>
              <TableCell className="max-md:p-0">
                <StatusChip status={invoice.displayStatus} />
              </TableCell>
              {OPTIONAL_COLUMNS.filter(([key]) => columns.has(key)).map(([key]) => (
                <TableCell key={key} className="max-md:hidden">
                  <StatusChip status={optionalCells[key]} />
                </TableCell>
              ))}
              <TableCell className="max-md:p-0">
                <StatusChip status={invoice.paymentStatus} />
              </TableCell>
              <TableCell className="max-md:p-0">
                <StatusChip status={invoice.reconciliationStatus} />
              </TableCell>
              <TableCell
                className="max-md:hidden"
                title={new Date(invoice.createdAt).toLocaleString(locale)}
              >
                {formatAdded(invoice.createdAt, locale)}
              </TableCell>
              <TableCell className="max-md:hidden">
                <InvoiceRowMenu invoice={invoice} canRetry={canRetry} linkState={state} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
