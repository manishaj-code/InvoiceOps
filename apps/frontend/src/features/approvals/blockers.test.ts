import { describe, expect, it } from 'vitest';
import type { Profile } from '@/types/auth';
import { approvalBlockers, blockerMessages } from './blockers';

const profile = (
  role: Profile['role'],
  requireSegregation = true,
): Pick<Profile, 'user' | 'role' | 'organization'> =>
  ({
    user: { id: 'u1', email: 'u@x.test', name: 'U' },
    role,
    organization: { requireSegregation },
  }) as Pick<Profile, 'user' | 'role' | 'organization'>;

const subject = (over = {}) => ({
  reviewStatus: 'REVIEWED' as const,
  approvalStatus: 'PENDING' as const,
  validationStatus: 'VALID' as const,
  submittedById: 'someone-else',
  ...over,
});

describe('approvalBlockers', () => {
  it('blocks both decisions until the invoice is submitted', () => {
    const result = approvalBlockers(subject({ reviewStatus: 'NEEDS_REVIEW' }), profile('APPROVER'));
    expect(result).toEqual({
      approve: 'Not yet submitted for approval.',
      reject: 'Not yet submitted for approval.',
      note: null,
    });
  });

  it('says a rejected invoice must be corrected and submitted again', () => {
    const result = approvalBlockers(
      subject({ reviewStatus: 'NEEDS_REVIEW', approvalStatus: 'REJECTED' }),
      profile('APPROVER'),
    );
    expect(result.approve).toBe('Rejected. It must be corrected and submitted again.');
    expect(result.reject).toBe(result.approve);
  });

  it('blocks approving, but not rejecting, an invalid invoice', () => {
    const result = approvalBlockers(subject({ validationStatus: 'INVALID' }), profile('APPROVER'));
    expect(result).toEqual({ approve: 'The invoice fails validation.', reject: null, note: null });
  });

  it('keeps a non-administrator from approving their own submission', () => {
    const result = approvalBlockers(subject({ submittedById: 'u1' }), profile('APPROVER'));
    expect(result.approve).toBe('You submitted this invoice, so someone else must approve it.');
    expect(result.reject).toBeNull();
  });

  it('lets an administrator approve their own submission with an override note', () => {
    const result = approvalBlockers(subject({ submittedById: 'u1' }), profile('ADMIN'));
    expect(result.approve).toBeNull();
    expect(result.note).toMatch(/administrator override/);
  });

  it('does not apply segregation when the organization turns it off', () => {
    const result = approvalBlockers(subject({ submittedById: 'u1' }), profile('APPROVER', false));
    expect(result).toEqual({ approve: null, reject: null, note: null });
  });

  it('reports validation before segregation for the same invoice', () => {
    const result = approvalBlockers(
      subject({ submittedById: 'u1', validationStatus: 'INVALID' }),
      profile('APPROVER'),
    );
    expect(result.approve).toBe('The invoice fails validation.');
  });
});

describe('blockerMessages', () => {
  it('lists each distinct message once', () => {
    const blockers = approvalBlockers(subject({ reviewStatus: 'NEEDS_REVIEW' }), profile('ADMIN'));
    expect(blockerMessages(blockers)).toEqual(['Not yet submitted for approval.']);
    expect(blockerMessages(null)).toEqual([]);
  });
});
