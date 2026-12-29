/** Only the filters the chosen report understands (the API refuses any other). */
import { useState } from 'react';
import { FormField } from '@/components/app/FormField';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useVendor } from '@/features/vendors/api';
import { VendorPicker, type VendorChoice } from '@/features/vendors/VendorPicker';
import type { ReportFilterName, ReportInfo } from '@/types/reports';
import { enumLabel } from '@/utils/format';

function VendorFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (vendorId: string) => void;
}) {
  const [chosen, setChosen] = useState<VendorChoice | null>(null);
  // After a reload only the id is in the URL; the name is looked up.
  const found = useVendor(value).data;
  return (
    <VendorPicker
      label="Vendor"
      emptyLabel="Any vendor"
      value={value ? (chosen?.id === value ? chosen : (found ?? null)) : null}
      onChange={(next) => {
        setChosen(next);
        onChange(next?.id ?? '');
      }}
    />
  );
}

export function ReportFilters({
  report,
  values,
  onChange,
}: {
  report: ReportInfo;
  values: Record<string, string>;
  onChange: (name: ReportFilterName, value: string) => void;
}) {
  const has = (name: ReportFilterName) => report.filters.includes(name);

  const dateInput = (name: 'from' | 'to', suffix: string) => (
    <FormField id={`report-${name}`} label={`${report.dateLabel} ${suffix}`}>
      <Input
        id={`report-${name}`}
        type="date"
        className="tabular-nums"
        value={values[name] ?? ''}
        onChange={(event) => onChange(name, event.target.value)}
      />
    </FormField>
  );

  const select = (name: 'status' | 'paymentStatus', label: string, options: string[]) => (
    <FormField id={`report-${name}`} label={label}>
      <NativeSelect
        id={`report-${name}`}
        value={values[name] ?? ''}
        onChange={(event) => onChange(name, event.target.value)}
      >
        <option value="">Any</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {enumLabel(option)}
          </option>
        ))}
      </NativeSelect>
    </FormField>
  );

  return (
    <section
      aria-label="Report filters"
      className="grid items-end gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {has('from') && dateInput('from', 'from')}
      {has('to') && dateInput('to', 'to')}
      {has('status') && select('status', 'Status', report.statuses)}
      {has('paymentStatus') && select('paymentStatus', 'Payment status', report.paymentStatuses)}
      {has('vendorId') && (
        <div className="sm:col-span-2">
          <VendorFilter
            value={values.vendorId ?? ''}
            onChange={(vendorId) => onChange('vendorId', vendorId)}
          />
        </div>
      )}
    </section>
  );
}

