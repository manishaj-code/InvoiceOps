import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Search, Wallet } from 'lucide-react';
import { EmptyState } from '@/components/app/EmptyState';
import { FormField } from '@/components/app/FormField';
import { MoreFilters } from '@/components/app/MoreFilters';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { LoadError } from '@/components/app/LoadError';
import { TableCard } from '@/components/app/TableCard';
import { TableSkeleton, type SkeletonColumn } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import { useVendor } from '@/features/vendors/api';
import { VendorPicker, type VendorChoice } from '@/features/vendors/VendorPicker';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { PAYMENTS_PAGE_SIZE, usePayments } from './api';
import { PaymentsTable } from './PaymentsTable';

const PAYMENT_SKELETON_COLUMNS: SkeletonColumn[] = [
  { header: 'Payment', bar: 'w-20' },
  { header: 'Vendor', bar: 'w-32' },
  { header: 'Date', bar: 'w-20' },
  { header: 'Method', bar: 'w-16' },
  { header: 'Amount', align: 'right', bar: 'w-24' },
  { header: 'Allocation', bar: 'w-24' },
  { header: 'Status', pill: true },
];

const FILTERS = ['q', 'vendorId', 'status', 'allocation', 'from', 'to'] as const;

const SORTS = [
  ['paymentDate:desc', 'Newest payment date'],
  ['paymentDate:asc', 'Oldest payment date'],
  ['amount:desc', 'Largest amount'],
  ['amount:asc', 'Smallest amount'],
  ['createdAt:desc', 'Recently recorded'],
] as const;

export function PaymentListPage() {
  const { organization } = useProfile();
  const mayWrite = usePermission('payment.write');
  // Filters live in the URL so a view survives reload and can be shared.
  const [search, setSearch] = useSearchParams();
  const [vendor, setVendor] = useState<VendorChoice | null>(null);
  // After a reload only the id is in the URL; the name is looked up.
  const filteredVendor = useVendor(search.get('vendorId') ?? '').data;
  const page = Math.max(1, Math.trunc(Number(search.get('page'))) || 1);
  const value = (key: string) => search.get(key) ?? '';
  const q = useDebouncedValue(value('q'), 300);
  const reversed = value('from') !== '' && value('to') !== '' && value('from') > value('to');

  const query: Record<string, string | number> = {
    page,
    sort: value('sort') || SORTS[0][0],
  };
  for (const key of FILTERS) {
    const entry = key === 'q' ? q.trim() : value(key);
    if (entry && !(reversed && (key === 'from' || key === 'to'))) query[key] = entry;
  }
  const { data, error, refetch } = usePayments(query);

  const change = (key: string, next: string) => {
    const params = new URLSearchParams(search);
    if (next) params.set(key, next);
    else params.delete(key);
    if (key !== 'page') params.delete('page');
    setSearch(params, { replace: key !== 'page' });
  };
  const filtered = FILTERS.some((key) => value(key) !== '');

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payments"
        description="Outgoing vendor payments, invoice allocations and their status."
      >
        {mayWrite && (
          <Button asChild>
            <Link to="/payments/new">Record payment</Link>
          </Button>
        )}
      </PageHeader>
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-full sm:w-72">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search payments"
            className="pl-8"
            placeholder="Payment no., reference, vendor..."
            value={value('q')}
            onChange={(event) => change('q', event.target.value)}
          />
        </div>
        <div className="w-full sm:w-[30rem]">
          <VendorPicker
            label="Vendor filter"
            hideLabel
            emptyLabel="All vendors"
            value={value('vendorId') ? (vendor ?? filteredVendor ?? null) : null}
            onChange={(next) => {
              setVendor(next);
              change('vendorId', next?.id ?? '');
            }}
          />
        </div>
        <NativeSelect
          aria-label="Sort payments"
          className="w-full sm:w-52"
          value={value('sort') || SORTS[0][0]}
          onChange={(event) => change('sort', event.target.value)}
        >
          {SORTS.map(([sort, label]) => (
            <option key={sort} value={sort}>
              {label}
            </option>
          ))}
        </NativeSelect>
        <MoreFilters
          activeCount={['allocation', 'status', 'from', 'to'].filter((key) => value(key)).length}
        >
          <FormField id="filter-allocation" label="Allocation">
            <NativeSelect
              id="filter-allocation"
              value={value('allocation')}
              onChange={(event) => change('allocation', event.target.value)}
            >
              <option value="">Any allocation</option>
              <option value="UNALLOCATED">Has unallocated money</option>
              <option value="ALLOCATED">Fully allocated</option>
            </NativeSelect>
          </FormField>
          <FormField id="filter-status" label="Status">
            <NativeSelect
              id="filter-status"
              value={value('status')}
              onChange={(event) => change('status', event.target.value)}
            >
              <option value="">Recorded and void</option>
              <option value="RECORDED">Recorded</option>
              <option value="VOID">Void</option>
            </NativeSelect>
          </FormField>
          <FormField id="filter-from" label="Paid from">
            <Input
              id="filter-from"
              type="date"
              className="tabular-nums"
              value={value('from')}
              onChange={(event) => change('from', event.target.value)}
            />
          </FormField>
          <FormField id="filter-to" label="Paid to">
            <Input
              id="filter-to"
              type="date"
              className="tabular-nums"
              value={value('to')}
              onChange={(event) => change('to', event.target.value)}
            />
          </FormField>
        </MoreFilters>
        {filtered && data?.meta.total !== 0 && (
          <Button variant="ghost" onClick={() => setSearch(new URLSearchParams(), { replace: true })}>
            Clear filters
          </Button>
        )}
      </div>      {reversed && (
        <p role="alert" className="text-destructive">
          The "from" date is after the "to" date.
        </p>
      )}
      {error ? (
        <LoadError title="Could not load payments" error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <TableSkeleton label="Loading payments" columns={PAYMENT_SKELETON_COLUMNS} />
      ) : data.meta.total === 0 ? (
        <EmptyState
          icon={Wallet}
          title={filtered ? 'No payments match these filters' : 'No payments yet'}
          description={
            filtered
              ? 'Widen the dates or clear a filter.'
              : 'Record a payment to start applying money to approved invoices.'
          }
        >
          {filtered ? (
            <Button variant="outline" onClick={() => setSearch(new URLSearchParams(), { replace: true })}>
              Clear filters
            </Button>
          ) : (
            mayWrite && (
              <Button asChild>
                <Link to="/payments/new">Record payment</Link>
              </Button>
            )
          )}
        </EmptyState>
      ) : (
        <>
          <TableCard>
            <PaymentsTable payments={data.data} locale={organization.locale} />
          </TableCard>
          <Pagination
            page={page}
            pageSize={PAYMENTS_PAGE_SIZE}
            total={data.meta.total}
            onPage={(next) => change('page', String(next))}
          />
        </>
      )}
    </div>
  );
}


