import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedControl, type SegmentOption } from '@/components/ui/segmented-control';
import {
  activePreset,
  presetRange,
  RANGE_PRESETS,
  type DateRange,
  type RangePreset,
} from './date-range';

const OPTIONS: readonly SegmentOption<RangePreset | 'CUSTOM'>[] = [
  ...RANGE_PRESETS,
  { value: 'CUSTOM', label: 'Custom' },
];

/** Presets fill the invoice-date `from`/`to` filters; Custom exposes the two dates. */
export function DateRangeControl({
  value,
  onChange,
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const matched = activePreset(value);
  const [customOpen, setCustomOpen] = useState(false);
  const selected = matched === 'CUSTOM' || customOpen ? 'CUSTOM' : matched;

  const choose = (choice: RangePreset | 'CUSTOM') => {
    setCustomOpen(choice === 'CUSTOM');
    if (choice !== 'CUSTOM') onChange(presetRange(choice));
  };

  return (
    <div className="flex flex-wrap items-end gap-3">
      <SegmentedControl
        appearance="range"
        label="Invoice date range"
        options={OPTIONS}
        value={selected}
        onChange={choose}
      />
      {selected === 'CUSTOM' && (
        <>
          <div className="grid gap-1">
            <Label htmlFor="filter-from">Invoice date from</Label>
            <Input
              id="filter-from"
              type="date"
              className="w-40"
              value={value.from}
              max={value.to || undefined}
              onChange={(event) => onChange({ ...value, from: event.target.value })}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="filter-to">to</Label>
            <Input
              id="filter-to"
              type="date"
              className="w-40"
              value={value.to}
              min={value.from || undefined}
              onChange={(event) => onChange({ ...value, to: event.target.value })}
            />
          </div>
        </>
      )}
    </div>
  );
}
