// What the assistant may offer for one invoice, and why it needs a person. Pure. The gate is
// the same one submission and approval use (approvals/approval-gate), so a card never offers
// something those services would refuse for a reason visible here.
import type {
  ApprovalStatus,
  DuplicateDecision,
  DuplicateKind,
  ProcessingStatus,
  ReviewStatus,
  Role,
  ValidationStatus,
} from '@prisma/client';
import {
  assertApprovable,
  assertSubmittable,
  type GateSnapshot,
} from '../../approvals/approval-gate';
import { AppException } from '../../common/exceptions/app.exception';
import type { ErrorCode } from '../../common/exceptions/error-codes';
import { CAPABILITIES } from '../../common/permissions';
import {
  MANDATORY_FIELD_KEYS,
  type RuleResult,
} from '../../validation/rules/types';

export const ASSISTANT_ACTIONS = ['submit', 'approve'] as const;
export type AssistantAction = (typeof ASSISTANT_ACTIONS)[number];

/** Who is looking, and the organization setting that limits them. */
export interface Actor {
  userId: string;
  role: Role;
  requireSegregation: boolean;
}

export interface WorkflowSubject {
  processingStatus: ProcessingStatus;
  reviewStatus: ReviewStatus;
  approvalStatus: ApprovalStatus;
  submittedById: string | null;
  validationStatus: ValidationStatus | null;
  /** Matches in which this invoice is the newer one (what the gate looks at). */
  duplicates: {
    matchedInvoiceId: string;
    kind: DuplicateKind;
    decision: DuplicateDecision;
  }[];
  /** Matches in which it is the older one. */
  matchedBy: { invoiceId: string; decision: DuplicateDecision }[];
  fields: {
    fieldKey: string;
    currentValue: string | null;
    reviewRequired: boolean;
  }[];
  lines: { reviewRequired: boolean }[];
  issues: RuleResult[];
  /** Set when extraction failed. */
  error: string | null;
}

export type Eligibility =
  | { allowed: true; code: null; reason: null }
  | { allowed: false; code: ErrorCode; reason: string };

export interface InvoiceWorkflow {
  approvalStatus: ApprovalStatus;
  reviewStatus: ReviewStatus;
  reviewReasons: string[];
  /** Possible duplicates that were not dismissed. */
  openDuplicates: number;
  submit: Eligibility;
  approve: Eligibility;
}

const FIELD_LABEL: Record<(typeof MANDATORY_FIELD_KEYS)[number], string> = {
  'invoice.number': 'invoice number',
  'invoice.date': 'invoice date',
  'vendor.name': 'vendor name',
  'invoice.currency': 'currency',
  'amount.total': 'total amount',
};

const MAX_REASONS = 8;

const ALLOWED: Eligibility = { allowed: true, code: null, reason: null };

const refused = (code: ErrorCode, reason: string): Eligibility => ({
  allowed: false,
  code,
  reason,
});

const counted = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

function missingFields(subject: WorkflowSubject) {
  const present = new Set(
    subject.fields
      .filter((field) => field.currentValue?.trim())
      .map((field) => field.fieldKey),
  );
  return MANDATORY_FIELD_KEYS.filter((key) => !present.has(key));
}

function reasons(subject: WorkflowSubject): string[] {
  if (subject.error) return [subject.error];
  if (
    subject.processingStatus !== 'SUCCEEDED' ||
    subject.approvalStatus === 'APPROVED'
  ) {
    return [];
  }
  const found: string[] = [];
  const missing = missingFields(subject);
  if (missing.length) {
    found.push(`Missing: ${missing.map((key) => FIELD_LABEL[key]).join(', ')}`);
  }
  for (const issue of subject.issues) {
    if (issue.severity !== 'INFO') found.push(issue.message);
  }
  const fields = subject.fields.filter((field) => field.reviewRequired).length;
  if (fields) {
    found.push(
      `${counted(fields, 'field was', 'fields were')} read with low certainty and should be checked`,
    );
  }
  const lines = subject.lines.filter((line) => line.reviewRequired).length;
  if (lines) {
    found.push(
      `${counted(lines, 'line item needs', 'line items need')} checking`,
    );
  }
  if (subject.duplicates.some((d) => d.decision === 'CONFIRMED_DUPLICATE')) {
    found.push('Confirmed as a duplicate of another invoice');
  }
  const pending = subject.duplicates.filter(
    (d) => d.decision === 'PENDING',
  ).length;
  if (pending) {
    found.push(
      `${counted(pending, 'possible duplicate is', 'possible duplicates are')} waiting for a decision`,
    );
  }
  const unique = [...new Set(found)];
  return unique.length > MAX_REASONS
    ? [
        ...unique.slice(0, MAX_REASONS),
        `and ${unique.length - MAX_REASONS} more`,
      ]
    : unique;
}

/** The gate's own refusal, or allowed. */
function gate(
  check: (snapshot: GateSnapshot) => void,
  subject: WorkflowSubject,
): Eligibility {
  try {
    check({
      processingStatus: subject.processingStatus,
      reviewStatus: subject.reviewStatus,
      validationStatus: subject.validationStatus,
      duplicates: subject.duplicates,
      missingFields: missingFields(subject),
    });
    return ALLOWED;
  } catch (error) {
    if (!(error instanceof AppException)) throw error;
    return refused(error.code, error.message);
  }
}

const has = (actor: Actor, capability: 'invoice.submit' | 'invoice.approve') =>
  CAPABILITIES[capability].some((role) => role === actor.role);

function submission(subject: WorkflowSubject, actor: Actor): Eligibility {
  if (!has(actor, 'invoice.submit')) {
    return refused('FORBIDDEN', 'Your role cannot submit invoices');
  }
  const state = 'INVALID_STATE_TRANSITION';
  if (subject.processingStatus !== 'SUCCEEDED') {
    return refused(state, 'Extraction has not finished successfully');
  }
  if (subject.approvalStatus === 'APPROVED') {
    return refused(state, 'Already approved');
  }
  if (subject.reviewStatus === 'REVIEWED') {
    return refused(state, 'Already submitted for approval');
  }
  if (subject.reviewStatus !== 'NEEDS_REVIEW') {
    return refused(state, 'Not ready to be submitted yet');
  }
  return gate(assertSubmittable, subject);
}

function approval(subject: WorkflowSubject, actor: Actor): Eligibility {
  if (!has(actor, 'invoice.approve')) {
    return refused('FORBIDDEN', 'Your role cannot approve invoices');
  }
  const state = 'INVALID_STATE_TRANSITION';
  if (subject.approvalStatus === 'APPROVED') {
    return refused(state, 'Already approved');
  }
  if (subject.approvalStatus === 'REJECTED') {
    return refused(
      state,
      'Rejected: it has to be corrected and submitted again',
    );
  }
  if (subject.reviewStatus !== 'REVIEWED') {
    return refused(state, 'Not submitted for approval yet');
  }
  const gated = gate(assertApprovable, subject);
  if (!gated.allowed) return gated;
  // Stricter than the approval screen: the assistant never offers an administrator the
  // segregation override (phase 13, decision 6).
  if (actor.requireSegregation && subject.submittedById === actor.userId) {
    return refused(
      'SEGREGATION_OF_DUTIES',
      'You submitted this invoice, so someone else must approve it',
    );
  }
  return ALLOWED;
}

/** Other invoices still linked to this one, however many ways each matched. */
function openPairs({ duplicates, matchedBy }: WorkflowSubject): number {
  const others = [
    ...duplicates.map((d) => ({ id: d.matchedInvoiceId, ...d })),
    ...matchedBy.map((d) => ({ id: d.invoiceId, ...d })),
  ].filter((d) => d.decision !== 'DISMISSED');
  return new Set(others.map((d) => d.id)).size;
}

export function workflowOf(
  subject: WorkflowSubject,
  actor: Actor,
): InvoiceWorkflow {
  return {
    approvalStatus: subject.approvalStatus,
    reviewStatus: subject.reviewStatus,
    reviewReasons: reasons(subject),
    openDuplicates: openPairs(subject),
    submit: submission(subject, actor),
    approve: approval(subject, actor),
  };
}
