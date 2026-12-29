import { Search } from 'lucide-react';
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import type { Vendor } from '@/types/vendors';
import { PICKER_PAGE_SIZE, useVendors } from './api';

export type VendorChoice = Pick<Vendor, 'id' | 'name' | 'currency'>;

/** Search plus select, so a vendor beyond the first page can still be chosen. */
export function VendorPicker({
  label,
  value,
  onChange,
  state = 'ALL',
  excludeId,
  emptyLabel = 'Choose a vendor',
  hideLabel = false,
}: {
  label: string;
  value: VendorChoice | null;
  onChange: (vendor: VendorChoice | null) => void;
  /** A deactivated vendor can still be paid, but not newly linked. */
  state?: 'ACTIVE' | 'ALL';
  excludeId?: string;
  emptyLabel?: string;
  /** Keeps the label for assistive technology only (a filter bar names it by its placeholder). */
  hideLabel?: boolean;
}) {
  const id = useId();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 300);
  const { data, error } = useVendors({
    q,
    state,
    page: 1,
    pageSize: PICKER_PAGE_SIZE,
  });
  // Merged vendors are history only.
  const found = (data?.data ?? []).filter((v) => !v.mergedIntoId && v.id !== excludeId);
  // The chosen vendor stays selectable when the search no longer finds it.
  const options = value && !found.some((v) => v.id === value.id) ? [value, ...found] : found;

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className={hideLabel ? 'sr-only' : 'leading-5'}>
        {label}
      </Label>
      {/* Search narrows the list; the select makes the choice. Side by side they read as one control. */}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            className="pl-8"
            aria-label={`Search ${label.toLowerCase()}`}
            placeholder="Search by name or GSTIN"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <NativeSelect
          id={id}
          value={value?.id ?? ''}
          onChange={(event) => onChange(options.find((v) => v.id === event.target.value) ?? null)}
        >
          <option value="">{emptyLabel}</option>
          {options.map((vendor) => (
            <option key={vendor.id} value={vendor.id}>
              {vendor.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      {error && <p className="text-sm text-destructive">{error.message}</p>}
      {data && data.meta.total > PICKER_PAGE_SIZE && (
        <p className="text-xs text-muted-foreground">
          Showing the first {PICKER_PAGE_SIZE}; search to narrow the list.
        </p>
      )}
    </div>
  );
}

