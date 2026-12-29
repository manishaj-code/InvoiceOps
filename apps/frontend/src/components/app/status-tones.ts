/** The one map from a status value to a tone (docs/ui-ux-redesign/05 §4). */
export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const TONE_CLASSES: Record<Tone, string> = {
  success: 'bg-success-soft text-success-ink',
  warning: 'bg-warning-soft text-warning-ink',
  danger: 'bg-danger-soft text-danger-ink',
  info: 'bg-info-soft text-info-ink',
  neutral: 'bg-neutral-soft text-neutral-ink',
};

/**
 * Values from every status enum. The same word never has two tones across enums
 * (NEEDS_REVIEW and SUCCEEDED are warning and success wherever they appear).
 */
export const STATUS_TONES: Record<string, Tone> = {
  // Processing, display status
  UPLOADED: 'neutral',
  QUEUED: 'info',
  PROCESSING: 'info',
  EXTRACTED: 'info',
  SUCCEEDED: 'success',
  FAILED: 'danger',
  // Review
  NOT_REVIEWED: 'neutral',
  NEEDS_REVIEW: 'warning',
  REVIEWED: 'success',
  // Approval
  PENDING: 'neutral',
  APPROVED: 'success',
  REJECTED: 'danger',
  // Payment
  UNPAID: 'neutral',
  PARTIALLY_PAID: 'warning',
  PAID: 'success',
  OVERPAID: 'warning',
  VOID: 'neutral',
  // Reconciliation
  NOT_RECONCILED: 'neutral',
  PARTIALLY_RECONCILED: 'warning',
  RECONCILED: 'success',
  // Bank matching (payments and statement lines)
  UNMATCHED: 'neutral',
  SUGGESTED: 'info',
  PARTIALLY_MATCHED: 'warning',
  MATCHED: 'success',
  // Validation
  VALID: 'success',
  WARNING: 'warning',
  INVALID: 'danger',
  // Job
  RUNNING: 'info',
  WAITING: 'warning',
  DEAD: 'danger',
  // Email intake
  IMPORTED: 'success',
  STORED: 'info',
  HELD: 'warning',
  IGNORED: 'neutral',
};

export const toneOf = (status: string): Tone => STATUS_TONES[status] ?? 'neutral';
