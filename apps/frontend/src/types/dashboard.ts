/** Shapes returned by /dashboard (docs/09). */
import type { ApprovalStatus, PaymentStatus, TxnReconState } from './enums';

export type DisplayStatus =
  | 'UPLOADED'
  | 'PROCESSING'
  | 'FAILED'
  | 'EXTRACTED'
  | 'NEEDS_REVIEW'
  | 'APPROVED'
  | 'REJECTED';

export interface CurrencyAmount {
  currency: string;
  amount: string;
}

export interface SettlementKpi {
  count: number;
  amounts: CurrencyAmount[];
}

export interface DashboardSummary {
  totalInvoices: number;
  totalAmounts: CurrencyAmount[];
  pendingReview: number;
  approved: number;
  duplicates: number;
  payments: { paid: SettlementKpi; unpaid: SettlementKpi } | null;
  reconciliationExceptions: number | null;
  includesDemoData: boolean;
}

export interface MonthlyPoint {
  month: string;
  count: number;
  amounts: CurrencyAmount[];
}

export interface VendorAmount {
  vendorId: string | null;
  name: string;
  currency: string;
  amount: string;
  count: number;
}

export interface DashboardTrends {
  monthly: MonthlyPoint[];
  undatedInvoices: number;
  statusDistribution: { status: DisplayStatus; count: number }[];
  vendors: VendorAmount[];
  payments: { currency: string; paid: string; outstanding: string }[] | null;
  reconciliation: { state: TxnReconState; count: number }[] | null;
}

export interface DashboardFilterOptions {
  vendors: { id: string; name: string }[];
}

/** Empty string means "not filtered"; the API client drops it from the query. */
export interface DashboardFilterValues {
  from: string;
  to: string;
  vendorId: string;
  approvalStatus: ApprovalStatus | '';
  paymentStatus: PaymentStatus | '';
}
