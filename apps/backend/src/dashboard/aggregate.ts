// Pure folding of database groups into the dashboard shapes, using Money only.
import { Money } from '../common/money/money';
import type {
  CurrencyAmount,
  MonthlyPoint,
  VendorAmount,
} from './dashboard.types';

export const MAX_VENDOR_BARS = 8;
export const OTHER_VENDORS = 'Other vendors';

type Decimalish = { toFixed(): string } | null;

export const money = (value: Decimalish | undefined): Money =>
  value ? Money.fromDecimal(value) : Money.zero();

/** Running totals keyed by currency. */
export class CurrencyTotals {
  private readonly totals = new Map<string, Money>();

  add(currency: string | null, value: Money): void {
    if (!currency) return;
    this.totals.set(
      currency,
      (this.totals.get(currency) ?? Money.zero()).add(value),
    );
  }

  get(currency: string): Money {
    return this.totals.get(currency) ?? Money.zero();
  }

  currencies(): string[] {
    return [...this.totals.keys()].sort();
  }

  list(): CurrencyAmount[] {
    return this.currencies().map((currency) => ({
      currency,
      amount: this.get(currency).toString(),
    }));
  }
}

export interface DatedGroup {
  invoiceDate: Date;
  currency: string | null;
  count: number;
  total: Decimalish;
}

function nextMonth(month: string): string {
  const [year, value] = month.split('-').map(Number);
  const next = new Date(Date.UTC(year, value, 1));
  return next.toISOString().slice(0, 7);
}

/** One point per calendar month from first to last, gaps included as zero. */
export function monthlySeries(groups: readonly DatedGroup[]): MonthlyPoint[] {
  const months = new Map<string, { count: number; totals: CurrencyTotals }>();
  for (const group of groups) {
    const month = group.invoiceDate.toISOString().slice(0, 7);
    const entry = months.get(month) ?? {
      count: 0,
      totals: new CurrencyTotals(),
    };
    entry.count += group.count;
    if (group.total) entry.totals.add(group.currency, money(group.total));
    months.set(month, entry);
  }

  const keys = [...months.keys()].sort();
  if (keys.length === 0) return [];

  const series: MonthlyPoint[] = [];
  const last = keys[keys.length - 1];
  for (let month = keys[0]; month <= last; month = nextMonth(month)) {
    const entry = months.get(month);
    series.push({
      month,
      count: entry?.count ?? 0,
      amounts: entry?.totals.list() ?? [],
    });
  }
  return series;
}

/** Largest vendors per currency; the tail is summed into one row. */
export function topVendors(
  rows: readonly VendorAmount[],
  limit: number = MAX_VENDOR_BARS,
): VendorAmount[] {
  const byCurrency = new Map<string, VendorAmount[]>();
  for (const row of rows) {
    const list = byCurrency.get(row.currency) ?? [];
    list.push(row);
    byCurrency.set(row.currency, list);
  }

  return [...byCurrency.keys()].sort().flatMap((currency) => {
    const sorted = byCurrency
      .get(currency)!
      .sort(
        (a, b) =>
          Money.parse(b.amount).cmp(Money.parse(a.amount)) ||
          a.name.localeCompare(b.name),
      );
    if (sorted.length <= limit) return sorted;
    const tail = sorted.slice(limit - 1);
    return [
      ...sorted.slice(0, limit - 1),
      {
        vendorId: null,
        name: OTHER_VENDORS,
        currency,
        amount: tail
          .reduce((sum, row) => sum.add(Money.parse(row.amount)), Money.zero())
          .toString(),
        count: tail.reduce((sum, row) => sum + row.count, 0),
      },
    ];
  });
}
