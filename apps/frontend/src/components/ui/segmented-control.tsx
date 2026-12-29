import { cn } from 'cn';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/**
 * `default` is the general pill; `compact` is the small Chart/Table and currency toggle on a
 * card; `range` is the bordered date-range bar with a blue selected segment.
 */
export type SegmentedAppearance = 'default' | 'compact' | 'range';

const GROUP: Record<SegmentedAppearance, string> = {
  default: 'gap-0.5 rounded-lg bg-muted p-0.5',
  compact: 'gap-0.5 rounded-md border bg-muted p-0.5',
  range: 'min-h-9 items-center gap-0.5 rounded-md border bg-card p-1',
};

const BUTTON: Record<SegmentedAppearance, string> = {
  default: 'rounded-md px-3 py-1 text-sm font-medium',
  compact: 'rounded-sm px-2.5 py-1 text-xs font-medium',
  range: 'h-7 rounded-sm px-2.5 text-xs font-medium',
};

const SELECTED: Record<SegmentedAppearance, string> = {
  default: 'bg-card text-foreground shadow-sm',
  compact: 'bg-card text-foreground',
  range: 'bg-info-soft text-primary',
};

/** A short list of mutually exclusive choices shown side by side. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  appearance = 'default',
  className,
}: {
  /** Names the group for assistive technology. */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  appearance?: SegmentedAppearance;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex flex-wrap', GROUP[appearance], className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              BUTTON[appearance],
              'outline-none transition-colors',
              'focus-visible:ring-[3px] focus-visible:ring-ring/50',
              selected ? SELECTED[appearance] : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
