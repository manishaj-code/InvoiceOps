import { Search, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  APPROVAL_STATUS_VALUES,
  PAYMENT_STATUS_VALUES,
  PROCESSING_STATUS_VALUES,
  REVIEW_STATUS_VALUES,
} from '@/types/enums';
import { enumLabel } from '@/utils/format';
import { FILTER_KEYS, type FilterKey, type ListParams } from './list-params';

const LABELS: Record<FilterKey, string> = {
  q: 'Search',
  displayStatus: 'Status',
  processingStatus: 'Processing',
  reviewStatus: 'Review',
  approvalStatus: 'Approval',
  paymentStatus: 'Payment',
  vendorId: 'Vendor',
  from: 'Invoice date from',
  to: 'Invoice date to',
  amountMin: 'Minimum amount',
  amountMax: 'Maximum amount',
};

const SELECTS = [
  ['processingStatus', PROCESSING_STATUS_VALUES],
  ['reviewStatus', REVIEW_STATUS_VALUES],
  ['approvalStatus', APPROVAL_STATUS_VALUES],
  ['paymentStatus', PAYMENT_STATUS_VALUES],
] as const;

const INPUTS = [
  ['from', 'date'],
  ['to', 'date'],
  ['amountMin', 'text'],
  ['amountMax', 'text'],
] as const;

function Field({
  name,
  children,
  hideLabel = false,
}: {
  name: FilterKey;
  children: ReactNode;
  /** Keeps the label for assistive technology; the control explains itself visually. */
  hideLabel?: boolean;
}) {
  return (
    <div className="grid gap-1">
      <Label htmlFor={`filter-${name}`} className={hideLabel ? 'sr-only' : undefined}>
        {LABELS[name]}
      </Label>
      {children}
    </div>
  );
}

export function InvoiceFilters({
  value,
  vendors,
  onChange,
  trailing,
}: {
  value: ListParams;
  vendors: { id: string; name: string }[];
  onChange: (change: Partial<ListParams>) => void;
  /** Shown at the end of the first row (the Columns menu). */
  trailing?: ReactNode;
}) {
  const [showMore, setShowMore] = useState(false);
  // The status is shown by the tabs above the table, not as a chip.
  const active = FILTER_KEYS.filter((key) => key !== 'displayStatus' && value[key] !== '');

  const chipValue = (key: FilterKey): string => {
    if (key === 'vendorId') {
      return vendors.find((vendor) => vendor.id === value.vendorId)?.name ?? 'Selected vendor';
    }
    return key.endsWith('Status') ? enumLabel(value[key]) : value[key];
  };

  const select = (name: FilterKey, options: readonly string[]) => (
    <Field key={name} name={name}>
      <NativeSelect
        id={`filter-${name}`}
        className="w-40"
        value={value[name]}
        onChange={(event) => onChange({ [name]: event.target.value })}
      >
        <option value="">All</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {enumLabel(option)}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );

  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">Invoice filters</legend>
      <div className="flex flex-wrap items-end gap-3">
        <Field name="q" hideLabel>
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="filter-q"
              type="search"
              className="w-72 pl-8"
              placeholder="Number, vendor or file name"
              value={value.q}
              onChange={(event) => onChange({ q: event.target.value })}
            />
          </div>
        </Field>
        <Field name="vendorId" hideLabel>
          <NativeSelect
            id="filter-vendorId"
            className="w-56"
            value={value.vendorId}
            onChange={(event) => onChange({ vendorId: event.target.value })}
          >
            <option value="">All vendors</option>
            {vendors.map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button variant="outline" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
          More filters
        </Button>
        {trailing && <div className="ml-auto">{trailing}</div>}
      </div>
      {showMore && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
          {SELECTS.map(([name, options]) => select(name, options))}
          {INPUTS.map(([name, type]) => (
            <Field key={name} name={name}>
              <Input
                id={`filter-${name}`}
                type={type}
                className="w-40"
                inputMode={type === 'text' ? 'decimal' : undefined}
                value={value[name]}
                onChange={(event) => onChange({ [name]: event.target.value })}
              />
            </Field>
          ))}
        </div>
      )}
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((key) => (
            <Button
              key={key}
              variant="secondary"
              size="sm"
              aria-label={`Remove filter ${LABELS[key]}`}
              onClick={() => onChange({ [key]: '' })}
            >
              {LABELS[key]}: {chipValue(key)}
              <X aria-hidden />
            </Button>
          ))}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])))}
          >
            Clear filters
          </Button>
        </div>
      )}
    </fieldset>
  );
}
