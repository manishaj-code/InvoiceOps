import type { ReactNode } from 'react';
import { StatusChip } from '@/components/app/StatusChip';
import { Progress } from '@/components/ui/progress';
import { formatMoney } from '@/utils/format';
import { fromCents } from '@/utils/money';
import type { AllocationCheck } from './allocation-math';

/**
 * Where the payment stands while the form is filled in. Every figure is taken from
 * `checkAllocations`; nothing is calculated a second time here.
 */
export function AllocationSummary({
  available,
  check,
  currency,
  locale,
  actions,
}: {
  /** In hundredths; null until the amount is a valid number. */
  available: bigint | null;
  check: AllocationCheck;
  currency: string;
  locale: string;
  /** The form's submit and cancel buttons, kept beside the figures they depend on. */
  actions?: ReactNode;
}) {
  const known = /^[A-Z]{3}$/.test(currency);
  const money = (cents: bigint) =>
    known ? formatMoney(fromCents(cents), currency, locale) : fromCents(cents);
  const total = available !== null && available > 0n ? available : null;

  const rows: [string, string][] = [
    ['Payment amount', total === null ? '—' : money(total)],
    ['Applied to invoices', money(check.allocated)],
    ['Left unallocated', check.remaining === null ? '—' : money(check.remaining)],
  ];

  return (
    <section
      aria-label="Allocation summary"
      className="space-y-4 rounded-lg border bg-card p-6 text-sm"
    >
      <h2 className="text-base font-semibold tracking-tight">Summary</h2>
      <Progress
        label="Share of the payment applied to invoices"
        // Hundredths fit a double exactly up to 2^53; this only draws the bar.
        value={Math.min(Number(check.allocated), Number(total ?? 0n))}
        max={Number(total ?? 0n)}
      />
      <dl className="space-y-3">
        {rows.map(([label, value], index) => {
          const last = index === rows.length - 1;
          return (
            <div
              key={label}
              className={`flex items-center justify-between gap-3 ${last ? 'border-t pt-3' : ''}`}
            >
              <dt className={last ? 'font-medium' : 'text-muted-foreground'}>{label}</dt>
              <dd className={`tabular-nums ${last ? 'text-base font-semibold' : 'font-medium'}`}>
                {value}
              </dd>
            </div>
          );
        })}
      </dl>
      {check.overpays && <StatusChip tone="warning" label="Includes an overpayment" />}
      {check.blocker && check.allocated > 0n && (
        <StatusChip tone="danger" label="Needs attention before saving" />
      )}
      {actions && <div className="space-y-2 border-t pt-4">{actions}</div>}
    </section>
  );
}

