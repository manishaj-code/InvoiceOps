// Month by month rows and the comparison of two periods, folded from records already read.
// Pure, with Money only: currencies stay apart and a percentage is never made from zero.
import { Money } from '../../common/money/money';
import { CurrencyTotals } from '../../dashboard/aggregate';
import { figure } from './kpi-filter';
import type { KpiChange, KpiFigure } from './kpi.types';
import type { DateWindow } from './period';

export const SERIES_MONTHS = 12;

export interface SeriesEntry {
  date: Date;
  currency: string;
  /** Separates rows of one month ("approved"); empty when there is only one kind. */
  kind: string;
  count: number;
  amount: Money;
}

const monthOf = (date: Date) => date.toISOString().slice(0, 7);

const shift = (month: string, by: number): string => {
  const [year, value] = month.split('-').map(Number);
  return monthOf(new Date(Date.UTC(year, value - 1 + by, 1)));
};

/** The last twelve months, for a series asked without a period. */
export function recentMonths(today: Date): DateWindow {
  const last = monthOf(today);
  const first = shift(last, 1 - SERIES_MONTHS);
  const [year, month] = last.split('-').map(Number);
  const to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return {
    from: `${first}-01`,
    to,
    label: `Last ${SERIES_MONTHS} months (${first}-01 to ${to})`,
  };
}

/**
 * One row per month, currency and kind, from the first month with a record to the end of the
 * window (never past today). A month without records in a currency is a zero row.
 */
export function monthRows(
  entries: SeriesEntry[],
  window: DateWindow,
  today: Date,
  unit: KpiFigure['unit'],
): KpiFigure[] {
  const sums = new Map<string, { amount: Money; count: number }>();
  for (const entry of entries) {
    const key = `${monthOf(entry.date)}|${entry.currency}|${entry.kind}`;
    const sum = sums.get(key) ?? { amount: Money.zero(), count: 0 };
    sums.set(key, {
      amount: sum.amount.add(entry.amount),
      count: sum.count + entry.count,
    });
  }
  if (sums.size === 0) return [];

  const months = entries.map((entry) => monthOf(entry.date)).sort();
  const currencies = [...new Set(entries.map((e) => e.currency))].sort();
  const kinds = [...new Set(entries.map((e) => e.kind))].sort();
  const now = monthOf(today);
  const end = window.to!.slice(0, 7);
  const last = [end < now ? end : now, months[months.length - 1]].sort()[1];

  const rows: KpiFigure[] = [];
  for (let month = months[0]; month <= last; month = shift(month, 1)) {
    for (const currency of currencies) {
      const present = kinds.flatMap((kind) => {
        const sum = sums.get(`${month}|${currency}|${kind}`);
        return sum ? [{ kind, ...sum }] : [];
      });
      if (present.length === 0) {
        rows.push(figure(month, currency, Money.zero().toString(), 0, unit));
      }
      for (const { kind, amount, count } of present) {
        rows.push(
          figure(
            kind ? `${month}, ${kind}` : month,
            currency,
            amount.toString(),
            count,
            unit,
          ),
        );
      }
    }
  }
  return rows;
}

export interface PeriodPart {
  currency: string;
  kind: string;
  count: number;
  amount: Money;
}

export interface PeriodSide {
  label: string;
  parts: PeriodPart[];
}

/**
 * Both periods as figures for every currency either of them has, and the change of the total
 * per currency. A period without records in a currency shows zero.
 */
export function comparePeriods(
  current: PeriodSide,
  previous: PeriodSide,
  unit: KpiFigure['unit'],
): { figures: KpiFigure[]; changes: KpiChange[] } {
  const sides = [previous, current];
  const currencies = [
    ...new Set(sides.flatMap((side) => side.parts.map((p) => p.currency))),
  ].sort();
  const totals = sides.map((side) => {
    const sum = new CurrencyTotals();
    for (const part of side.parts) sum.add(part.currency, part.amount);
    return sum;
  });

  const figures = currencies.flatMap((currency) =>
    sides.flatMap((side) => {
      const parts = side.parts.filter((part) => part.currency === currency);
      if (parts.length === 0) {
        return [figure(side.label, currency, Money.zero().toString(), 0, unit)];
      }
      const kinds = [...new Set(parts.map((part) => part.kind))].sort();
      return kinds.map((kind) => {
        const same = parts.filter((part) => part.kind === kind);
        return figure(
          kind ? `${side.label}, ${kind}` : side.label,
          currency,
          same
            .reduce((sum, part) => sum.add(part.amount), Money.zero())
            .toString(),
          same.reduce((sum, part) => sum + part.count, 0),
          unit,
        );
      });
    }),
  );

  const changes = currencies.map((currency) => {
    const [before, after] = totals.map((total) => total.get(currency));
    return {
      currency,
      difference: after.sub(before).toString(),
      percent: after.percentChangeFrom(before),
    };
  });
  return { figures, changes };
}
