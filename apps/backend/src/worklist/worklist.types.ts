// The Daily Work Agent's inputs and answer (docs/36).
import type { PaymentStatus } from '@prisma/client';
import type { WorkflowSubject } from '../assistant/workflow/invoice-workflow';

/** 1 act now · 2 due soon · 3 failed or blocked · 4 bank rows · 5 when there is time. */
export type WorkLevel = 1 | 2 | 3 | 4 | 5;

export type WorkKind =
  | 'record_payment'
  | 'link_vendor'
  | 'compare_duplicate'
  | 'reopen_duplicate'
  | 'reject_duplicate'
  | 'approve'
  | 'approval_blocked'
  | 'submit'
  | 'review'
  | 'fix'
  | 'run_checks'
  | 'retry'
  | 'reconcile';

export interface WorkInvoice extends WorkflowSubject {
  id: string;
  invoiceNumber: string | null;
  fileName: string | null;
  vendorId: string | null;
  vendorName: string | null;
  currency: string | null;
  total: string | null;
  /** Total less allocations and adjustments; null without a total. */
  outstanding: string | null;
  paymentStatus: PaymentStatus;
  /** YYYY-MM-DD. */
  dueDate: string | null;
  createdAt: string;
}

/** The open money-out rows of one statement in one currency. */
export interface WorkBankGroup {
  statementId: string;
  statementName: string;
  currency: string;
  rows: number;
  /** Money out not yet matched, as a positive amount. */
  amount: string;
  /** Date of the oldest open row, YYYY-MM-DD. */
  oldest: string;
}

export interface WorkItem {
  key: string;
  kind: WorkKind;
  level: WorkLevel;
  title: string;
  subtitle: string | null;
  /** Why the item is on the list, or what blocks it. */
  reason: string;
  nextStep: string;
  /** The screen where the step is taken. */
  href: string;
  amount: string | null;
  currency: string | null;
  dueDate: string | null;
  /** Orders items of equal level and amount: oldest first. */
  since: string;
}

export interface Worklist {
  items: WorkItem[];
  total: number;
  /** Items past the cap. */
  omitted: number;
  /** The day the list was worked out for (UTC). */
  today: string;
}
