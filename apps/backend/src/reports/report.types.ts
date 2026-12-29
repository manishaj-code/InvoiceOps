// What a report is: fixed columns, the filters it understands, and one loader.
import type { Capability } from '../common/permissions';
import type { OrgClient } from '../prisma/tenant-prisma';

export type ColumnType = 'text' | 'date' | 'money' | 'number';

export interface ReportColumn {
  key: string;
  label: string;
  type: ColumnType;
  /** Omitted for users without `payment.view`. */
  paymentData?: boolean;
}

/** Money is a decimal string; `id` identifies the record for links. */
export type ReportRow = Record<string, string | number | null>;

export const FILTER_NAMES = [
  'from',
  'to',
  'vendorId',
  'status',
  'paymentStatus',
] as const;
export type FilterName = (typeof FILTER_NAMES)[number];
export type ReportFilters = Partial<Record<FilterName, string>>;

export interface ReportDefinition {
  type: string;
  title: string;
  /** Who may see it (docs/21: the approver gets invoice reports only). */
  capability: Capability;
  /** What `from`/`to` are compared with. */
  dateLabel: string;
  filters: readonly FilterName[];
  statuses?: readonly string[];
  paymentStatuses?: readonly string[];
  columns: readonly ReportColumn[];
  load(db: OrgClient, filters: ReportFilters): Promise<ReportRow[]>;
}
