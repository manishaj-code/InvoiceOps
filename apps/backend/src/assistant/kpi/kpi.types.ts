// The figures the chat can answer and the card that carries one (docs/33). Every figure is
// read-only and computed here, never by the language model.
export const KPI_INTENTS = [
  'kpi_match_rate',
  'kpi_overdue',
  'kpi_outstanding',
  'kpi_top_vendors',
  'kpi_invoice_totals',
  'kpi_paid',
  'kpi_pending_reconciliation',
  'kpi_expenses_by_vendor',
  'kpi_monthly_invoices',
  'kpi_monthly_payments',
  'kpi_compare',
] as const;
export type KpiIntent = (typeof KPI_INTENTS)[number];

export const isKpiIntent = (name: string): name is KpiIntent =>
  (KPI_INTENTS as readonly string[]).includes(name);

/** `summary`: the figures only. `records`: the figures and the records behind them. */
export const KPI_DETAILS = ['summary', 'records'] as const;
export type KpiDetail = (typeof KPI_DETAILS)[number];

export const COMPARE_MEASURES = ['expenses', 'paid'] as const;
export type CompareMeasure = (typeof COMPARE_MEASURES)[number];

/** What was asked. The browser sends the last one back so a follow-up can build on it. */
export interface KpiQuery {
  intent: KpiIntent;
  /** A keyword from `period.ts`, `YYYY-MM` or `YYYY`. Absent means all time. */
  period?: string;
  /** `kpi_compare` only: the period `period` is compared with. */
  compareTo?: string;
  /** `kpi_compare` only; absent means expenses. */
  measure?: CompareMeasure;
  vendor?: string;
  currency?: string;
  /** Absent means the whole organization's records. */
  scope?: 'current_upload';
  /** Absent means `summary`: the records behind a figure are listed only when asked for. */
  detail?: KpiDetail;
}

export interface KpiFigure {
  label: string;
  currency: string | null;
  amount: string | null;
  count: number | null;
  /** What `count` counts. */
  unit: 'invoice' | 'payment' | 'transaction';
}

/** One record behind a figure. */
export interface KpiRecord {
  kind: 'invoice' | 'payment' | 'transaction';
  /** The id of the invoice, payment allocation or bank row. */
  id: string;
  /** The invoice to open; a payment opens the invoice it was applied to. */
  invoiceId: string | null;
  statementId: string | null;
  title: string;
  subtitle: string | null;
  date: string | null;
  /** How `date` reads: "due", "dated", "paid" or "on". */
  dateLabel: 'due' | 'dated' | 'paid' | 'on';
  currency: string | null;
  amount: string | null;
}

/** Later period against the earlier one; `percent` is null when the earlier total is zero. */
export interface KpiChange {
  currency: string;
  difference: string;
  percent: string | null;
}

/**
 * `available` includes a real zero. `no_records`: nothing matches the scope and filters.
 * `unavailable`: the records the figure needs were never provided.
 */
export type KpiAvailability = 'available' | 'no_records' | 'unavailable';

/** Which screen holds the records behind a figure; the browser owns the routes. */
export type KpiSource =
  'reconciliation' | 'report_outstanding' | 'vendors' | 'invoices' | 'payments';

export interface KpiCard {
  type: 'kpi';
  query: KpiQuery;
  title: string;
  scope: 'current_upload' | 'organization';
  periodLabel: string;
  filters: { label: string; value: string }[];
  definition: string;
  notes: string[];
  availability: KpiAvailability;
  /** Why there is no figure; null when `available`. */
  message: string | null;
  figures: KpiFigure[];
  changes: KpiChange[];
  /** Only the match rate has one; `percent` is null when there is nothing to divide by. */
  rate: {
    numerator: number;
    denominator: number;
    percent: string | null;
  } | null;
  /** The first records behind the figure. */
  records: KpiRecord[];
  moreRecords: number;
  source: KpiSource;
  statementId: string | null;
  /** When the records were read. */
  asOf: string;
}
