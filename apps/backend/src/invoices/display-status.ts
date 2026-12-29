// The single derivation of the status shown for an invoice (contracts §7).
import { ApprovalStatus, ProcessingStatus, ReviewStatus } from '@prisma/client';

export const DISPLAY_STATUSES = [
  'UPLOADED',
  'PROCESSING',
  'FAILED',
  'EXTRACTED',
  'NEEDS_REVIEW',
  'APPROVED',
  'REJECTED',
] as const;

export type DisplayStatus = (typeof DISPLAY_STATUSES)[number];

export interface StatusAxes {
  processingStatus: ProcessingStatus;
  reviewStatus: ReviewStatus;
  approvalStatus: ApprovalStatus;
}

export function invoiceDisplayStatus({
  processingStatus,
  reviewStatus,
  approvalStatus,
}: StatusAxes): DisplayStatus {
  if (processingStatus === ProcessingStatus.FAILED) return 'FAILED';
  if (
    processingStatus === ProcessingStatus.UPLOADED ||
    processingStatus === ProcessingStatus.QUEUED
  ) {
    return 'UPLOADED';
  }
  if (processingStatus === ProcessingStatus.PROCESSING) return 'PROCESSING';
  if (approvalStatus === ApprovalStatus.REJECTED) return 'REJECTED';
  if (approvalStatus === ApprovalStatus.APPROVED) return 'APPROVED';
  return reviewStatus === ReviewStatus.NOT_REVIEWED
    ? 'EXTRACTED'
    : 'NEEDS_REVIEW';
}
