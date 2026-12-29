import { invoiceDisplayStatus, StatusAxes } from './display-status';

const base: StatusAxes = {
  processingStatus: 'SUCCEEDED',
  reviewStatus: 'NOT_REVIEWED',
  approvalStatus: 'PENDING',
};

describe('invoiceDisplayStatus', () => {
  it.each<[Partial<StatusAxes>, string]>([
    [{ processingStatus: 'FAILED' }, 'FAILED'],
    [{ processingStatus: 'UPLOADED' }, 'UPLOADED'],
    [{ processingStatus: 'QUEUED' }, 'UPLOADED'],
    [{ processingStatus: 'PROCESSING' }, 'PROCESSING'],
    [{ approvalStatus: 'REJECTED', reviewStatus: 'REVIEWED' }, 'REJECTED'],
    [{ approvalStatus: 'APPROVED', reviewStatus: 'REVIEWED' }, 'APPROVED'],
    [{ reviewStatus: 'NEEDS_REVIEW' }, 'NEEDS_REVIEW'],
    [{ reviewStatus: 'REVIEWED' }, 'NEEDS_REVIEW'],
    [{}, 'EXTRACTED'],
  ])('%j is %s', (axes, expected) => {
    expect(invoiceDisplayStatus({ ...base, ...axes })).toBe(expected);
  });
});
