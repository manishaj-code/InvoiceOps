import { Role } from '@prisma/client';
import { MANDATORY_FIELD_KEYS } from '../../validation/rules/types';
import {
  workflowOf,
  type Actor,
  type WorkflowSubject,
} from './invoice-workflow';

const fields = MANDATORY_FIELD_KEYS.map((fieldKey) => ({
  fieldKey,
  currentValue: 'x',
  reviewRequired: false,
}));

const subject = (over: Partial<WorkflowSubject> = {}): WorkflowSubject => ({
  processingStatus: 'SUCCEEDED',
  reviewStatus: 'NEEDS_REVIEW',
  approvalStatus: 'PENDING',
  submittedById: null,
  validationStatus: 'VALID',
  duplicates: [],
  matchedBy: [],
  fields,
  lines: [],
  issues: [],
  error: null,
  ...over,
});

const actor = (role: Role, requireSegregation = true): Actor => ({
  userId: 'me',
  role,
  requireSegregation,
});

const submitted = (submittedById: string) =>
  subject({ reviewStatus: 'REVIEWED', submittedById });

describe('workflowOf', () => {
  it('offers Submit to an accountant and keeps Approve from them', () => {
    const { submit, approve } = workflowOf(subject(), actor(Role.ACCOUNTANT));
    expect(submit.allowed).toBe(true);
    expect(approve).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
  });

  it('offers an administrator approval of a colleague’s submission', () => {
    const { approve, submit } = workflowOf(
      submitted('someone else'),
      actor(Role.ADMIN),
    );
    expect(approve.allowed).toBe(true);
    expect(submit.reason).toBe('Already submitted for approval');
  });

  it('never offers the segregation override, even to an administrator', () => {
    expect(
      workflowOf(submitted('me'), actor(Role.ADMIN)).approve,
    ).toMatchObject({ allowed: false, code: 'SEGREGATION_OF_DUTIES' });
    expect(
      workflowOf(submitted('me'), actor(Role.ADMIN, false)).approve.allowed,
    ).toBe(true);
  });

  it.each([
    [{ processingStatus: 'PROCESSING' as const }, 'INVALID_STATE_TRANSITION'],
    [{ approvalStatus: 'APPROVED' as const }, 'INVALID_STATE_TRANSITION'],
    [{ validationStatus: 'INVALID' as const }, 'VALIDATION_BLOCKS_APPROVAL'],
    [{ validationStatus: null }, 'VALIDATION_BLOCKS_APPROVAL'],
    [{ fields: [] }, 'VALIDATION_BLOCKS_APPROVAL'],
    [
      {
        duplicates: [
          {
            matchedInvoiceId: 'a',
            kind: 'EXACT_INVOICE' as const,
            decision: 'PENDING' as const,
          },
        ],
      },
      'DUPLICATE_BLOCKS_APPROVAL',
    ],
  ])('refuses both actions for %j', (over, code) => {
    expect(workflowOf(subject(over), actor(Role.ADMIN)).submit).toMatchObject({
      allowed: false,
      code,
    });
    expect(workflowOf(subject(over), actor(Role.ADMIN)).approve.allowed).toBe(
      false,
    );
  });

  it('says why a person is needed, from the record only', () => {
    const { reviewReasons } = workflowOf(
      subject({
        fields: [
          ...fields.slice(1),
          { fieldKey: 'vendor.email', currentValue: 'a', reviewRequired: true },
        ],
        lines: [{ reviewRequired: true }, { reviewRequired: true }],
        issues: [
          {
            code: 'R1',
            severity: 'WARNING',
            status: 'FAILED',
            message: 'Totals differ by 5.00',
          },
          {
            code: 'R2',
            severity: 'INFO',
            status: 'FAILED',
            message: 'For information',
          },
        ],
        duplicates: [
          { matchedInvoiceId: 'a', kind: 'POTENTIAL', decision: 'PENDING' },
        ],
      }),
      actor(Role.ACCOUNTANT),
    );
    expect(reviewReasons).toEqual([
      'Missing: invoice number',
      'Totals differ by 5.00',
      '1 field was read with low certainty and should be checked',
      '2 line items need checking',
      '1 possible duplicate is waiting for a decision',
    ]);
  });

  it('shows the extraction error for a failed invoice and nothing for an approved one', () => {
    const who = actor(Role.ADMIN);
    expect(
      workflowOf(
        subject({ processingStatus: 'FAILED', error: 'Could not be read' }),
        who,
      ).reviewReasons,
    ).toEqual(['Could not be read']);
    expect(
      workflowOf(subject({ approvalStatus: 'APPROVED' }), who).reviewReasons,
    ).toEqual([]);
  });

  it('counts an invoice matched in two ways as one duplicate', () => {
    const pair = { matchedInvoiceId: 'other', decision: 'PENDING' } as const;
    const { openDuplicates } = workflowOf(
      subject({
        duplicates: [
          { ...pair, kind: 'EXACT_DOCUMENT' },
          { ...pair, kind: 'EXACT_INVOICE' },
        ],
      }),
      actor(Role.ADMIN),
    );
    expect(openDuplicates).toBe(1);
  });

  it('counts possible duplicates from both sides, without dismissed ones', () => {
    const { openDuplicates } = workflowOf(
      subject({
        duplicates: [
          { matchedInvoiceId: 'a', kind: 'POTENTIAL', decision: 'DISMISSED' },
        ],
        matchedBy: [{ invoiceId: 'b', decision: 'PENDING' }],
      }),
      actor(Role.ADMIN),
    );
    expect(openDuplicates).toBe(1);
  });
});
