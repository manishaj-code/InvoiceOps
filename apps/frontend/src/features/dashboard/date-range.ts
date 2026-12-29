/** Date presets for the dashboard; they only fill the existing `from` and `to` filters. */
export type RangePreset = 'ALL' | 'LAST_30' | 'THIS_MONTH' | 'LAST_QUARTER' | 'THIS_YEAR';

export const RANGE_PRESETS: readonly { value: RangePreset; label: string }[] = [
  { value: 'ALL', label: 'All time' },
  { value: 'LAST_30', label: 'Last 30 days' },
  { value: 'THIS_MONTH', label: 'This month' },
  { value: 'LAST_QUARTER', label: 'Last quarter' },
  { value: 'THIS_YEAR', label: 'This year' },
];

export interface DateRange {
  from: string;
  to: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
// Local calendar date: "today" is the viewer's day, not the UTC day.
const iso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const LAST_30_DAYS_BACK = 29;
const MONTHS_PER_QUARTER = 3;

export function presetRange(preset: RangePreset, today: Date = new Date()): DateRange {
  const year = today.getFullYear();
  const month = today.getMonth();
  switch (preset) {
    case 'ALL':
      return { from: '', to: '' };
    case 'LAST_30':
      return {
        from: iso(new Date(year, month, today.getDate() - LAST_30_DAYS_BACK)),
        to: iso(today),
      };
    case 'THIS_MONTH':
      return { from: iso(new Date(year, month, 1)), to: iso(new Date(year, month + 1, 0)) };
    case 'LAST_QUARTER': {
      // A negative month rolls into the previous year.
      const start = (Math.floor(month / MONTHS_PER_QUARTER) - 1) * MONTHS_PER_QUARTER;
      return {
        from: iso(new Date(year, start, 1)),
        to: iso(new Date(year, start + MONTHS_PER_QUARTER, 0)),
      };
    }
    case 'THIS_YEAR':
      return { from: `${year}-01-01`, to: `${year}-12-31` };
  }
}

/** The preset a range equals, or `CUSTOM` when it is any other range. */
export function activePreset({ from, to }: DateRange, today: Date = new Date()): RangePreset | 'CUSTOM' {
  const match = RANGE_PRESETS.find((preset) => {
    const range = presetRange(preset.value, today);
    return range.from === from && range.to === to;
  });
  return match?.value ?? 'CUSTOM';
}
