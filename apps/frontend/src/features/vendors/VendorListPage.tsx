import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Building2 } from 'lucide-react';
import { EmptyState } from '@/components/app/EmptyState';
import { StatusChip } from '@/components/app/StatusChip';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { LoadError } from '@/components/app/LoadError';
import { TableCard } from '@/components/app/TableCard';
import { TableSkeleton, type SkeletonColumn } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePermission } from '@/features/auth/auth-context';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useVendors, VENDORS_PAGE_SIZE, type VendorListQuery } from './api';
import { VendorFormDialog } from './VendorFormDialog';

type VendorState = VendorListQuery['state'];
const VENDOR_SKELETON_COLUMNS: SkeletonColumn[] = [
  { header: 'Name', bar: 'w-36' },
  { header: 'GSTIN / tax number', bar: 'w-28' },
  { header: 'Email', bar: 'w-32' },
  { header: 'Currency', bar: 'w-12' },
  { header: 'State', pill: true },
];

const STATES: readonly VendorState[] = ['ACTIVE', 'INACTIVE', 'ALL'];

export function VendorListPage() {
  const mayWrite = usePermission('vendor.write');
  const navigate = useNavigate();
  // Filters and page live in the URL so a view survives reload and can be shared.
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const search = params.get('q') ?? '';
  const stateParam = params.get('state');
  const state: VendorState = STATES.find((entry) => entry === stateParam) ?? 'ACTIVE';
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const q = useDebouncedValue(search, 300);
  const { data, error, refetch } = useVendors({ q, state, page });

  const change = (key: string, next: string) => {
    const updated = new URLSearchParams(params);
    if (next) updated.set(key, next);
    else updated.delete(key);
    if (key !== 'page') updated.delete('page');
    setParams(updated, { replace: key !== 'page' });
  };
  const filtered = search !== '' || state !== 'ACTIVE';

  return (
    <div className="space-y-4">
      <PageHeader title="Vendors">
        {mayWrite && <Button onClick={() => setAdding(true)}>Add vendor</Button>}
      </PageHeader>
      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          aria-label="Search vendors"
          placeholder="Search by name, GSTIN or tax number"
          className="max-w-xs"
          value={search}
          onChange={(event) => change('q', event.target.value)}
        />
        <NativeSelect
          aria-label="Vendor state"
          className="w-auto"
          value={state}
          onChange={(event) => change('state', event.target.value === 'ACTIVE' ? '' : event.target.value)}
        >
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="ALL">All</option>
        </NativeSelect>
        {filtered && (
          <Button variant="ghost" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
            Clear filters
          </Button>
        )}
      </div>
      {error ? (
        <LoadError title="Could not load vendors" error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <TableSkeleton label="Loading vendors" columns={VENDOR_SKELETON_COLUMNS} />
      ) : data.meta.total === 0 ? (
        <EmptyState
          icon={Building2}
          title={filtered ? 'No vendors match' : 'No vendors yet'}
          description={
            filtered
              ? 'Try clearing your search or switching the state filter to All.'
              : 'Add your suppliers manually, or upload invoices and InvoiceOps will match vendor records automatically.'
          }
        >
          {filtered ? (
            <Button variant="outline" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              Clear filters
            </Button>
          ) : (
            mayWrite && <Button onClick={() => setAdding(true)}>Add vendor</Button>
          )}
        </EmptyState>
      ) : (
        <>
          <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>GSTIN / tax number</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead>State</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((vendor) => (
                <TableRow key={vendor.id}>
                  <TableCell>
                    <Link to={`/vendors/${vendor.id}`} className="text-primary hover:underline">
                      {vendor.name}
                    </Link>
                  </TableCell>
                  <TableCell>{vendor.gstin ?? vendor.taxRegNo ?? '\u2014'}</TableCell>
                  <TableCell>{vendor.email ?? '\u2014'}</TableCell>
                  <TableCell>{vendor.currency ?? '\u2014'}</TableCell>
                  <TableCell>
                    <StatusChip
                      tone={vendor.mergedIntoId || !vendor.isActive ? 'neutral' : 'success'}
                      label={vendor.mergedIntoId ? 'Merged' : vendor.isActive ? 'Active' : 'Inactive'}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </TableCard>
          <Pagination
            page={page}
            pageSize={VENDORS_PAGE_SIZE}
            total={data.meta.total}
            onPage={(next) => change('page', String(next))}
          />
        </>
      )}
      <VendorFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(vendor) => void navigate(`/vendors/${vendor.id}`)}
      />
    </div>
  );
}
