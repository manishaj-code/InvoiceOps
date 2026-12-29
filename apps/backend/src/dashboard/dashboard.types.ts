import type { TxnReconState } from '@prisma/client';
import type { DisplayStatus } from '../invoices/display-status';

/** Money is a decimal string and is never added across currencies. */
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
  /** null: the caller may not see payments. */
  payments: { paid: SettlementKpi; unpaid: SettlementKpi } | null;
  /** null: the caller may not see reconciliation. */
  reconciliationExceptions: number | null;
  includesDemoData: boolean;
}

export interface MonthlyPoint {
  /** YYYY-MM */
  month: string;
  count: number;
  amounts: CurrencyAmount[];
}

export interface VendorAmount {
  /** null for the "Other vendors" and "No vendor" rows. */
  vendorId: string | null;
  name: string;
  currency: string;
  amount: string;
  count: number;
}

export interface DashboardTrends {
  monthly: MonthlyPoint[];
  /** Invoices left out of the monthly series because they have no date. */
  undatedInvoices: number;
  statusDistribution: { status: DisplayStatus; count: number }[];
  vendors: VendorAmount[];
  payments: { currency: string; paid: string; outstanding: string }[] | null;
  reconciliation: { state: TxnReconState; count: number }[] | null;
}

export interface DashboardFilterOptions {
  vendors: { id: string; name: string }[];
}
