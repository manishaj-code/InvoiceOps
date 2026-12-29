import { formatAmount } from '@/utils/format';

/** An amount for display. Without a currency it says so; one is never guessed. */
export function Money({
  value,
  currency,
  locale,
}: {
  value: string | null;
  currency: string | null;
  locale: string;
}) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  return <span className="tabular-nums">{formatAmount(value, currency, locale)}</span>;
}
