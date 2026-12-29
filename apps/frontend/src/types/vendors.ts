/** Shapes returned by the vendor routes (docs/09). */
export interface Vendor {
  id: string;
  name: string;
  address: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  taxRegNo: string | null;
  currency: string | null;
  isActive: boolean;
  mergedIntoId: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VendorTotals {
  currency: string;
  invoiced: string;
  paid: string;
  outstanding: string;
}

export interface VendorDetail extends Vendor {
  invoiceCount: number;
  totals: VendorTotals[];
}

export interface VendorSuggestions {
  exact: Vendor | null;
  similar: Vendor[];
}

export interface MergeResult {
  mergedId: string;
  intoId: string;
  movedInvoices: number;
  movedPayments: number;
  checksRefreshed: boolean;
}

export interface VendorLinkResult {
  invoiceId: string;
  vendorId: string;
  checksRefreshed: boolean;
}

/** Body of create and edit; an empty string clears an optional value. */
export interface VendorInput {
  name: string;
  address: string;
  email: string;
  phone: string;
  gstin: string;
  taxRegNo: string;
  currency: string;
}
