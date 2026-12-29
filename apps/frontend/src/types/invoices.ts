/** Shapes returned by the invoice routes (docs/09). */
import type { DisplayStatus } from './dashboard';
import type {
  ApprovalStatus,
  InvoiceSource,
  JobStage,
  JobStatus,
  PaymentStatus,
  ProcessingStatus,
  ProviderMode,
  ReviewStatus,
  ValidationStatus,
} from './enums';

/** Derived from confirmed bank matches (docs/09). */
export type ReconciliationStatus = 'NOT_RECONCILED' | 'PARTIALLY_RECONCILED' | 'RECONCILED';

export interface InvoiceSummary {
  id: string;
  invoiceNumber: string | null;
  vendor: { id: string; name: string } | null;
  invoiceDate: string | null;
  dueDate: string | null;
  currency: string | null;
  totalAmount: string | null;
  processingStatus: ProcessingStatus;
  reviewStatus: ReviewStatus;
  approvalStatus: ApprovalStatus;
  paymentStatus: PaymentStatus;
  reconciliationStatus: ReconciliationStatus;
  displayStatus: DisplayStatus;
  /** Null for demo seed records, which have no stored document. */
  fileName: string | null;
  /** confirmed: this is the copy. copies: newer invoices confirmed as copies of it. */
  duplicates: { pending: number; confirmed: number; copies: number };
  isDemo: boolean;
  createdAt: string;
  source: InvoiceSource;
  /** The email an imported invoice came from; null for an upload. */
  email: { sender: string; subject: string; receivedAt: string } | null;
}

export interface UploadLimits {
  maxUploadMb: number;
  maxFiles: number;
}

export interface UploadResult {
  fileName: string;
  status: 'STORED' | 'REJECTED';
  invoiceId: string | null;
  warnings: { code: string; message: string; matchedInvoiceId: string }[];
  error?: { code: string; message: string };
}

export interface InvoiceJob {
  id: string;
  attempt: number;
  status: JobStatus;
  stage: JobStage;
  providerMode: ProviderMode | null;
  lastError: string | null;
  startedAt: string | null;
  nextRunAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobStatusResult {
  processingStatus: ProcessingStatus;
  latest: InvoiceJob | null;
  attempts: InvoiceJob[];
}

/** `GET /invoices/:id`, limited to what the screens read. */
export interface InvoiceDetail extends InvoiceSummary {
  validationStatus: ValidationStatus | null;
  providerMode: ProviderMode | null;
  document: { fileName: string; mimeType: string; sizeBytes: number } | null;
  counts: { fields: number; lineItems: number; approvals: number };
  /** Sent back with a correction, so a stale edit is refused. */
  version: number;
  /** Who sent it for approval; null until it is submitted. */
  submittedById: string | null;
}

export interface ActivityItem {
  id: string;
  source: 'AUDIT' | 'APPROVAL';
  action: string;
  actor: { id: string; name: string } | null;
  comment: string | null;
  createdAt: string;
}