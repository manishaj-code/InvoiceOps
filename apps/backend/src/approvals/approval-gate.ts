// What must be true before an invoice may be submitted or approved (docs/13, 14,
// 17). Submission (5B) and approval (8A) both go through these.
import type {
  DuplicateDecision,
  DuplicateKind,
  ProcessingStatus,
  ReviewStatus,
  ValidationStatus,
} from '@prisma/client';
import { AppException } from '../common/exceptions/app.exception';
import type { OrgTransaction } from '../prisma/tenant-prisma';
import { MANDATORY_FIELD_KEYS } from '../validation/rules/types';

export interface GateSnapshot {
  processingStatus: ProcessingStatus;
  reviewStatus: ReviewStatus;
  /** Latest validation run, or null when none exists. */
  validationStatus: ValidationStatus | null;
  /** Matches in which this invoice is the newer one. */
  duplicates: { kind: DuplicateKind; decision: DuplicateDecision }[];
  missingFields: string[];
}

export function assertSubmittable(invoice: GateSnapshot): void {
  if (invoice.processingStatus !== 'SUCCEEDED') {
    throw new AppException(
      'INVALID_STATE_TRANSITION',
      'The invoice has not been processed successfully',
    );
  }
  const { duplicates, missingFields, validationStatus } = invoice;
  if (duplicates.some((d) => d.decision === 'CONFIRMED_DUPLICATE')) {
    throw new AppException(
      'DUPLICATE_BLOCKS_APPROVAL',
      'The invoice is a confirmed duplicate',
    );
  }
  if (
    duplicates.some((d) => d.decision === 'PENDING' && d.kind !== 'POTENTIAL')
  ) {
    throw new AppException(
      'DUPLICATE_BLOCKS_APPROVAL',
      'Decide the exact duplicate matches first',
    );
  }
  if (missingFields.length) {
    throw new AppException(
      'VALIDATION_BLOCKS_APPROVAL',
      'Mandatory fields are missing',
      missingFields.map((field) => ({ field })),
    );
  }
  if (validationStatus === null || validationStatus === 'INVALID') {
    throw new AppException(
      'VALIDATION_BLOCKS_APPROVAL',
      validationStatus === null
        ? 'The invoice has not been validated'
        : 'The invoice fails validation',
    );
  }
}

export function assertApprovable(invoice: GateSnapshot): void {
  assertSubmittable(invoice);
  if (invoice.reviewStatus !== 'REVIEWED') {
    throw new AppException(
      'INVALID_STATE_TRANSITION',
      'The invoice has not been submitted for approval',
    );
  }
}

/** Read inside the transaction that acts on the answer. */
export async function loadGateSnapshot(
  db: OrgTransaction,
  invoiceId: string,
): Promise<GateSnapshot> {
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, deletedAt: null },
    select: {
      processingStatus: true,
      reviewStatus: true,
      fields: { select: { fieldKey: true, currentValue: true } },
      validations: {
        orderBy: { runAt: 'desc' },
        take: 1,
        select: { status: true },
      },
      duplicatesAsSubject: {
        where: { matchedInvoice: { deletedAt: null } },
        select: { kind: true, decision: true },
      },
    },
  });
  if (!invoice) throw new AppException('NOT_FOUND', 'Invoice not found');

  const present = new Set(
    invoice.fields
      .filter((field) => field.currentValue?.trim())
      .map((field) => field.fieldKey),
  );
  return {
    processingStatus: invoice.processingStatus,
    reviewStatus: invoice.reviewStatus,
    validationStatus: invoice.validations[0]?.status ?? null,
    duplicates: invoice.duplicatesAsSubject,
    missingFields: MANDATORY_FIELD_KEYS.filter((key) => !present.has(key)),
  };
}
