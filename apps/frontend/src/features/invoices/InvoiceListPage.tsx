import { FileText, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/app/EmptyState';
import { TableCard } from '@/components/app/TableCard';
import { TableSkeleton, type SkeletonColumn } from '@/components/app/skeletons';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Button } from '@/components/ui/button';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useLocalStorage } from '@/hooks/use-local-storage';
import { useEmailIntake, usePermission, useProfile } from '@/features/auth/auth-context';
import { useFilterOptions } from '@/features/dashboard/api';
import { useInvoices, useRetryInvoices } from './api';
import { ColumnsMenu } from './ColumnsMenu';
import { InvoiceFilters } from './InvoiceFilters';
import { InvoiceTable } from './InvoiceTable';
import { LoadError } from '@/components/app/LoadError';
import { invoiceName, isRetryable, parseColumns } from './invoice-row';
import {
  FILTER_KEYS,
  PAGE_SIZE,
  parseListParams,
  rangeError,
  withChange,
  type ListParams,
} from './list-params';
import { StatusTabs } from './StatusTabs';

const SEARCH_DELAY_MS = 300;
const SKELETON_ROWS = 8;
const COLUMNS_STORAGE_KEY = 'invoiceops.invoice-columns';

const INVOICE_SKELETON_COLUMNS: SkeletonColumn[] = [
  { header: 'Invoice', bar: 'w-20' },
  { header: 'Vendor', bar: 'w-32' },
  { header: 'Dates', align: 'right', bar: 'w-20' },
  { header: 'Total', align: 'right', bar: 'w-24' },
  { header: 'Stage', pill: true, bar: 'w-24' },
  { header: 'Payment', pill: true },
  { header: 'Reconciliation', pill: true },
  { header: 'Added', align: 'right', bar: 'w-16' },
];

export function InvoiceListPage() {
  const { organization } = useProfile();
  const canUpload = usePermission('invoice.upload');
  const emailIntake = useEmailIntake();
  const canRetry = usePermission('invoice.process');
  const canExport = usePermission('report.view');
  const [search, setSearch] = useSearchParams();
  const params = parseListParams(search);
  const invalid = rangeError(params);
  // While a range is reversed, the last valid results stay on screen.
  const usable = invalid ? { ...params, from: '', to: '', amountMin: '', amountMax: '' } : params;
  // Typing in a filter must not send one request per keystroke.
  const q = useDebouncedValue(usable.q, SEARCH_DELAY_MS);
  const { data, error, refetch, isPlaceholderData } = useInvoices({ ...usable, q });
  // The vendors API arrives in 6A; the dashboard already lists them.
  const vendors = useFilterOptions().data?.vendors ?? [];
  const retry = useRetryInvoices();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [storedColumns, storeColumns] = useLocalStorage(COLUMNS_STORAGE_KEY, '');
  const columns = parseColumns(storedColumns);

  const invoices = data?.data ?? [];
  // Only rows still on screen and still failed can be retried.
  const chosen = invoices.filter((invoice) => selected.has(invoice.id) && isRetryable(invoice));
  // The same rows the list polls for (see listPollInterval).
  const inFlight = invoices.filter(
    (invoice) => invoice.processingStatus === 'QUEUED' || invoice.processingStatus === 'PROCESSING',
  ).length;
  const filtered = FILTER_KEYS.some((key) => params[key] !== '');

  const change = (next: Partial<ListParams>) => {
    setSelected(new Set());
    // Typing replaces the history entry; moving between pages adds one.
    setSearch(withChange(params, next), { replace: next.page === undefined });
  };

  const toggle = (ids: string[], checked: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  };

  const nameOf = (id: string) => {
    const invoice = invoices.find((item) => item.id === id);
    return invoice ? invoiceName(invoice) : id;
  };

  const clearFilters = () =>
    change(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Invoices"
        count={data?.meta.total}
      >
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <Button variant="outline" asChild>
              <Link to="/reports?report=invoices">Export</Link>
            </Button>
          )}
          {emailIntake && canUpload && (
            <Button variant="outline" asChild>
              <Link to="/invoices/email">Email imports</Link>
            </Button>
          )}
          {canUpload && (
            <Button asChild>
              <Link to="/invoices/upload">Upload invoices</Link>
            </Button>
          )}
        </div>
      </PageHeader>
      <StatusTabs value={params.displayStatus} onChange={(displayStatus) => change({ displayStatus })} />
      <InvoiceFilters
        value={params}
        vendors={vendors}
        onChange={change}
        trailing={
          invoices.length > 0 && (
            <ColumnsMenu shown={columns} onChange={(next) => storeColumns([...next].join(','))} />
          )
        }
      />
      {invalid && (
        <p role="alert" className="text-destructive">
          {invalid}
        </p>
      )}
      {chosen.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2">
          <span className="px-2 font-medium">{chosen.length} selected</span>
          <Button
            disabled={retry.isPending}
            onClick={() =>
              retry.mutate(
                chosen.map((invoice) => invoice.id),
                { onSuccess: () => setSelected(new Set()) },
              )
            }
          >
            {retry.isPending ? 'Retrying…' : `Retry ${chosen.length} failed`}
          </Button>
          <Button variant="ghost" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </div>
      )}
      {retry.data && (
        <div role="status" className="flex items-start justify-between gap-2 rounded-lg border p-3">
          <div>
            {retry.data.failures.length > 0 && (
              <p className="font-medium">
                Retry completed with {retry.data.failures.length}{' '}
                {retry.data.failures.length === 1 ? 'failure' : 'failures'}
              </p>
            )}
            <p>{retry.data.retried} queued for processing</p>
            {retry.data.failures.map((failure) => (
              <p key={failure.id} className="text-destructive">
                {nameOf(failure.id)}: {failure.message}
              </p>
            ))}
          </div>
          <Button variant="ghost" size="icon" aria-label="Dismiss" onClick={() => retry.reset()}>
            <X aria-hidden />
          </Button>
        </div>
      )}
      {error ? (
        <LoadError title="Could not load invoices" error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <TableSkeleton label="Loading invoices" columns={INVOICE_SKELETON_COLUMNS} rows={SKELETON_ROWS} />
      ) : data.meta.total === 0 ? (
        filtered ? (
          <EmptyState
            icon={FileText}
            title="No invoices match these filters"
            description="Try adjusting your search query, status tab, or vendor filters."
          >
            <Button variant="outline" onClick={clearFilters}>
              Clear filters
            </Button>
          </EmptyState>
        ) : (
          <EmptyState
            icon={FileText}
            title="No invoices yet"
            description="Upload a PDF or image to start AI extraction, human review, and payment tracking."
          >
            {canUpload && (
              <Button asChild>
                <Link to="/invoices/upload">Upload your first invoice</Link>
              </Button>
            )}
          </EmptyState>
        )
      ) : (
        <>
          {(inFlight > 0 || isPlaceholderData) && (
            <div className="flex items-center justify-end gap-3 text-muted-foreground">
              {inFlight > 0 && (
                <p className="flex items-center gap-1.5">
                  <RefreshCw aria-hidden className="size-3.5" />
                  Live-refreshing while {inFlight} {inFlight === 1 ? 'invoice is' : 'invoices are'} processing
                </p>
              )}
              {isPlaceholderData && <p role="status">Updating…</p>}
            </div>
          )}
          <TableCard>
          <InvoiceTable
            invoices={invoices}
            locale={organization.locale}
            today={new Date().toISOString().slice(0, 10)}
            sort={params.sort}
            onSort={(sort) => change({ sort })}
            columns={columns}
            canRetry={canRetry}
            selection={canRetry ? { selected, toggle } : undefined}
          />
          </TableCard>
          <Pagination
            page={params.page}
            pageSize={PAGE_SIZE}
            total={data.meta.total}
            onPage={(page) => change({ page })}
            noun="invoices"
          />
        </>
      )}
    </div>
  );
}
