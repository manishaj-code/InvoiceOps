import { InvoiceStateService } from './invoice-state.service';

describe('InvoiceStateService', () => {
  const state = new InvoiceStateService();

  it('allows the documented moves', () => {
    expect(state.can('processing', 'FAILED', 'QUEUED')).toBe(true);
    expect(state.can('processing', 'UPLOADED', 'QUEUED')).toBe(true);
    expect(state.can('review', 'REVIEWED', 'NEEDS_REVIEW')).toBe(true);
    expect(state.can('approval', 'REJECTED', 'PENDING')).toBe(true);
  });

  it('throws INVALID_STATE_TRANSITION for any other move', () => {
    expect(() => state.assert('processing', 'SUCCEEDED', 'QUEUED')).toThrow(
      'Cannot change processing status from SUCCEEDED to QUEUED',
    );
    expect(() => state.assert('approval', 'APPROVED', 'REJECTED')).toThrow();
    expect(() => state.assert('review', 'NOT_REVIEWED', 'REVIEWED')).toThrow();
  });
});
