/** Shapes returned by the approval routes (docs/09 "Approvals"). */
import type { ApprovalAction, ApprovalStatus, ReviewStatus, ValidationStatus } from './enums';
import type { InvoiceSummary } from './invoices';

export type ReviewQueue = 'approver' | 'accountant';

export interface QueueRow extends InvoiceSummary {
  queue: ReviewQueue;
  version: number;
  validationStatus: ValidationStatus | null;
  submittedBy: { id: string; name: string | null } | null;
  submittedAt: string | null;
}

/** A queue the user does not work is null. */
export interface QueueCounts {
  approver: number | null;
  accountant: number | null;
  total: number;
}

export interface DecisionResult {
  invoiceId: string;
  reviewStatus: ReviewStatus;
  approvalStatus: ApprovalStatus;
  version: number;
  decision: {
    id: string;
    action: ApprovalAction;
    userId: string;
    userName: string | null;
    comment: string | null;
    createdAt: string;
  };
}
