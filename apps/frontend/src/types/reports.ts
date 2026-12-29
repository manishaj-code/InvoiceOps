/** Shapes returned by the report routes (docs/09 "Reports"). */
export type ReportFilterName = 'from' | 'to' | 'vendorId' | 'status' | 'paymentStatus';

export interface ReportInfo {
  type: string;
  title: string;
  /** What `from`/`to` are compared with. */
  dateLabel: string;
  filters: ReportFilterName[];
  statuses: string[];
  paymentStatuses: string[];
}

export interface ReportColumn {
  key: string;
  label: string;
  type: 'text' | 'date' | 'money' | 'number';
}

/** Money is a decimal string; `id` identifies the record for links. */
export type ReportRow = Record<string, string | number | null>;

export interface ReportPreview {
  type: string;
  title: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  /** Over every row, per currency. */
  totals: { currency: string | null; values: Record<string, string> }[];
}

export type ExportFormat = 'csv' | 'xlsx';
