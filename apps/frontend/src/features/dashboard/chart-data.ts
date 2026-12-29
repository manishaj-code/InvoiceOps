/** API series → rows the chart components and their table views share. */
import { toneOf, type Tone } from '@/components/app/status-tones';
import type { DashboardFilterValues, DashboardTrends } from '@/types/dashboard';
import type { TxnReconState } from '@/types/enums';
import { enumLabel, formatMoney, formatMonth } from '@/utils/format';
import { TONE_FILL } from './charts/chart-theme';
import { invoicesHref } from './links';

export interface ChartRow {
  label: string;
  /** Plotting position only; `text` carries the exact figure that is shown. */
  value: number;
  text: string;
  /** Semantic colour; rows without one use the default series colour. */
  fill?: string;
  /** Where clicking the row leads (the invoices behind it). */
  href?: string;
}

export interface ChartSpec {
  title: string;
  description?: string;
  categoryLabel: string;
  valueLabel: string;
  /** Columns for a time series, bars for named categories, a donut for shares, one stacked bar for two parts. */
  kind: 'columns' | 'bars' | 'donut' | 'stacked';
  /** Carries the currency choice that the three amount charts share. */
  currencyControl?: boolean;
  rows: ChartRow[];
}

const RECON_TONES: Record<TxnReconState, Tone> = {
  MATCHED: 'success',
  PARTIALLY_MATCHED: 'warning',
  SUGGESTED: 'info',
  UNMATCHED: 'danger',
};

const countRow = (label: string, count: number): ChartRow => ({
  label,
  value: count,
  text: String(count),
});

export function currenciesOf(trends: DashboardTrends): string[] {
  return [...new Set(trends.vendors.map((vendor) => vendor.currency))].sort();
}

export function chartSpecs(
  trends: DashboardTrends,
  currency: string,
  locale: string,
  filters: DashboardFilterValues,
): ChartSpec[] {
  const moneyRow = (label: string, amount: string): ChartRow => ({
    label,
    value: Number(amount),
    text: formatMoney(amount, currency, locale),
  });
  const undated =
    trends.undatedInvoices > 0
      ? `${trends.undatedInvoices} invoices without an invoice date are not shown.`
      : undefined;
  const inCurrency = currency ? `In ${currency}` : undefined;

  const specs: ChartSpec[] = [
    {
      title: 'Monthly invoice volume',
      description: undated,
      categoryLabel: 'Month',
      valueLabel: 'Invoices',
      kind: 'columns',
      rows: trends.monthly.map((point) => countRow(formatMonth(point.month, locale), point.count)),
    },
    {
      title: 'Monthly invoice amount',
      currencyControl: true,
      description: inCurrency,
      categoryLabel: 'Month',
      valueLabel: 'Amount',
      kind: 'columns',
      rows: currency
        ? trends.monthly.map((point) =>
            moneyRow(
              formatMonth(point.month, locale),
              point.amounts.find((a) => a.currency === currency)?.amount ?? '0',
            ),
          )
        : [],
    },
  ];

  if (trends.payments) {
    const row = trends.payments.find((entry) => entry.currency === currency);
    specs.push({
      title: 'Paid vs outstanding',
      description: inCurrency && `${inCurrency}, approved invoices only`,
      categoryLabel: 'Settlement',
      valueLabel: 'Amount',
      kind: 'stacked',
      rows: row
        ? [
            { ...moneyRow('Paid', row.paid), fill: TONE_FILL.success },
            {
              ...moneyRow('Outstanding', row.outstanding),
              fill: TONE_FILL.warning,
            },
          ]
        : [],
    });
  }

  specs.push(
    {
      title: 'Invoice status',
      categoryLabel: 'Status',
      valueLabel: 'Invoices',
      kind: 'donut',
      rows: trends.statusDistribution.map(({ status, count }) => ({
        ...countRow(enumLabel(status), count),
        fill: TONE_FILL[toneOf(status)],
        href: invoicesHref(filters, { displayStatus: status }) ?? undefined,
      })),
    },
    {
      title: 'Amount by vendor',
      description: inCurrency,
      categoryLabel: 'Vendor',
      valueLabel: 'Amount',
      kind: 'bars',
      rows: trends.vendors
        .filter((vendor) => vendor.currency === currency)
        .map((vendor) => ({
          ...moneyRow(vendor.name, vendor.amount),
          href: vendor.vendorId
            ? (invoicesHref(filters, { vendorId: vendor.vendorId }) ?? undefined)
            : undefined,
        })),
    },
  );

  if (trends.reconciliation) {
    specs.push({
      title: 'Reconciliation',
      description: 'Bank rows by state. Only the date filter applies.',
      categoryLabel: 'State',
      valueLabel: 'Bank rows',
      kind: 'bars',
      rows: trends.reconciliation.map(({ state, count }) => ({
        ...countRow(enumLabel(state), count),
        fill: TONE_FILL[RECON_TONES[state]],
      })),
    });
  }
  return specs;
}
