/**
 * Why an invoice cannot be approved or rejected right now (docs/17). One definition for the
 * invoice page and, later, the review queue; the server applies the same rules and more.
 */
import type { Profile } from '@/types/auth';
import type { InvoiceDetail } from '@/types/invoices';

export interface ApprovalBlockers {
  /** Null when approving is allowed. */
  approve: string | null;
  /** Null when rejecting is allowed. */
  reject: string | null;
  /** An informational note shown next to an allowed action. */
  note: string | null;
}

type Subject = Pick<
  InvoiceDetail,
  'reviewStatus' | 'approvalStatus' | 'validationStatus' | 'submittedById'
>;

export function approvalBlockers(
  invoice: Subject,
  { user, role, organization }: Pick<Profile, 'user' | 'role' | 'organization'>,
): ApprovalBlockers {
  if (invoice.reviewStatus !== 'REVIEWED') {
    const reason =
      invoice.approvalStatus === 'REJECTED'
        ? 'Rejected. It must be corrected and submitted again.'
        : 'Not yet submitted for approval.';
    return { approve: reason, reject: reason, note: null };
  }
  const own = invoice.submittedById === user.id && organization.requireSegregation;
  let approve: string | null = null;
  if (invoice.validationStatus === 'INVALID') approve = 'The invoice fails validation.';
  else if (own && role !== 'ADMIN') {
    approve = 'You submitted this invoice, so someone else must approve it.';
  }
  const note =
    own && role === 'ADMIN'
      ? 'You submitted this invoice. Approving it is recorded as an administrator override.'
      : null;
  return { approve, reject: null, note };
}

/** The distinct messages to show for a set of blockers. */
export function blockerMessages(blockers: ApprovalBlockers | null): string[] {
  if (!blockers) return [];
  return [...new Set([blockers.approve, blockers.reject, blockers.note])].filter(
    (message): message is string => message !== null,
  );
}
