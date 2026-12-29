// The one place that says which lifecycle moves are legal (docs/17).
import { Injectable } from '@nestjs/common';
import { ApprovalStatus, ProcessingStatus, ReviewStatus } from '@prisma/client';
import { AppException } from '../common/exceptions/app.exception';

interface Axes {
  processing: ProcessingStatus;
  review: ReviewStatus;
  approval: ApprovalStatus;
}

const TRANSITIONS: {
  [K in keyof Axes]: Record<Axes[K], readonly Axes[K][]>;
} = {
  processing: {
    UPLOADED: ['QUEUED'],
    QUEUED: ['PROCESSING'],
    PROCESSING: ['SUCCEEDED', 'FAILED'],
    SUCCEEDED: [],
    FAILED: ['QUEUED'],
  },
  review: {
    NOT_REVIEWED: ['NEEDS_REVIEW'],
    NEEDS_REVIEW: ['REVIEWED'],
    REVIEWED: ['NEEDS_REVIEW'],
  },
  approval: {
    PENDING: ['APPROVED', 'REJECTED'],
    // Admin reopen only; the approval service enforces the role (docs/17).
    APPROVED: ['PENDING'],
    REJECTED: ['PENDING'],
  },
};

@Injectable()
export class InvoiceStateService {
  can<K extends keyof Axes>(axis: K, from: Axes[K], to: Axes[K]): boolean {
    return (TRANSITIONS[axis][from] as readonly Axes[K][]).includes(to);
  }

  assert<K extends keyof Axes>(axis: K, from: Axes[K], to: Axes[K]): void {
    if (!this.can(axis, from, to)) {
      throw new AppException(
        'INVALID_STATE_TRANSITION',
        `Cannot change ${axis} status from ${from} to ${to}`,
      );
    }
  }
}
