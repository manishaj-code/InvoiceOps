import { ListFilter, X } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import type { DashboardFilterValues } from '@/types/dashboard';
import { APPROVAL_STATUS_VALUES, PAYMENT_STATUS_VALUES } from '@/types/enums';
import { enumLabel } from '@/utils/format';
import { DateRangeControl } from './DateRangeControl';
import { activePreset, RANGE_PRESETS } from './date-range';
import { hasFilters, NO_FILTERS } from './filter-params';

interface Chip {
  key: string;
  text: string;
  clear: Partial<DashboardFilterValues>;
}

function chipsOf(value: DashboardFilterValues, vendors: { id: string; name: string }[]): Chip[] {
  const chips: Chip[] = [];
  if (value.from || value.to) {
    const preset = activePreset(value);
    const text =
      preset === 'CUSTOM'
        ? `${value.from || 'Any'} to ${value.to || 'Any'}`
        : (RANGE_PRESETS.find((option) => option.value === preset)?.label ?? preset);
    chips.push({
      key: 'range',
      text: `Invoice date: ${text}`,
      clear: { from: '', to: '' },
    });
  }
  if (value.vendorId) {
    const name = vendors.find((vendor) => vendor.id === value.vendorId)?.name ?? 'Selected vendor';
    chips.push({
      key: 'vendor',
      text: `Vendor: ${name}`,
      clear: { vendorId: '' },
    });
  }
  if (value.approvalStatus) {
    chips.push({
      key: 'approval',
      text: `Approval: ${enumLabel(value.approvalStatus)}`,
      clear: { approvalStatus: '' },
    });
  }
  if (value.paymentStatus) {
    chips.push({
      key: 'payment',
      text: `Payment: ${enumLabel(value.paymentStatus)}`,
      clear: { paymentStatus: '' },
    });
  }
  return chips;
}

export function DashboardFilters({
  value,
  vendors,
  onChange,
}: {
  value: DashboardFilterValues;
  vendors: { id: string; name: string }[];
  onChange: (next: DashboardFilterValues) => void;
}) {
  const panelId = useId();
  // A filter in the URL opens the panel so it is never hidden while it is applied.
  const [open, setOpen] = useState(
    Boolean(value.vendorId || value.approvalStatus || value.paymentStatus),
  );
  const set = (patch: Partial<DashboardFilterValues>) => onChange({ ...value, ...patch });
  const chips = chipsOf(value, vendors);

  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">Dashboard filters</legend>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <DateRangeControl value={value} onChange={(range) => set(range)} />
        <Button
          variant="outline"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          <ListFilter aria-hidden />
          Filters
        </Button>
      </div>
      <div id={panelId} hidden={!open} className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <Label htmlFor="filter-vendor">Vendor</Label>
          <NativeSelect
            id="filter-vendor"
            className="w-56"
            value={value.vendorId}
            onChange={(event) => set({ vendorId: event.target.value })}
          >
            <option value="">All vendors</option>
            {vendors.map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="filter-approval">Approval</Label>
          <NativeSelect
            id="filter-approval"
            className="w-36"
            value={value.approvalStatus}
            onChange={(event) =>
              set({
                approvalStatus: event.target.value as DashboardFilterValues['approvalStatus'],
              })
            }
          >
            <option value="">All</option>
            {APPROVAL_STATUS_VALUES.map((status) => (
              <option key={status} value={status}>
                {enumLabel(status)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="filter-payment">Payment status</Label>
          <NativeSelect
            id="filter-payment"
            className="w-40"
            value={value.paymentStatus}
            onChange={(event) =>
              set({
                paymentStatus: event.target.value as DashboardFilterValues['paymentStatus'],
              })
            }
          >
            <option value="">All</option>
            {PAYMENT_STATUS_VALUES.map((status) => (
              <option key={status} value={status}>
                {enumLabel(status)}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      {hasFilters(value) && (
        <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <li
              key={chip.key}
              className="inline-flex h-6 items-center gap-1.5 rounded-full bg-info-soft pr-1.5 pl-2.5 text-xs font-medium text-info-ink"
            >
              {chip.text}
              <button
                type="button"
                aria-label={`Remove filter: ${chip.text}`}
                onClick={() => set(chip.clear)}
                className="rounded-full p-0.5 outline-none hover:bg-card focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <X aria-hidden className="size-3" />
              </button>
            </li>
          ))}
          <li>
            <Button variant="ghost" size="sm" onClick={() => onChange(NO_FILTERS)}>
              Clear filters
            </Button>
          </li>
        </ul>
      )}
    </fieldset>
  );
}
