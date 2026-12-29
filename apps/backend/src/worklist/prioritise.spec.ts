import type { Role } from '@prisma/client';
import type { Actor } from '../assistant/workflow/invoice-workflow';
import { MANDATORY_FIELD_KEYS } from '../validation/rules/types';
import { prioritise } from './prioritise';
import type { WorkBankGroup, WorkInvoice } from './worklist.types';

const TODAY = '2026-12-25';

const actor = (role: Role, userId = 'me'): Actor => ({
  userId,
  role,
  requireSegregation: true,
});

const fields = MANDATORY_FIELD_KEYS.map((fieldKey) => ({
  fieldKey,
  currentValue: 'x',
  reviewRequired: false,
}));

let sequence = 0;
function invoice(extra: Partial<WorkInvoice> = {}): WorkInvoice {
  sequence += 1;
  return {
    id: `i${sequence}`,
    invoiceNumber: `INV-${sequence}`,
    fileName: 'a.pdf',
    vendorId: 'v1',
    vendorName: 'Vendor',
    currency: 'INR',
    total: '100.00',
    outstanding: '100.00',
    processingStatus: 'SUCCEEDED',
    reviewStatus: 'NEEDS_REVIEW',
    approvalStatus: 'PENDING',
    paymentStatus: 'UNPAID',
    submittedById: null,
    dueDate: '2027-02-01',
    createdAt: '2026-12-01T00:00:00.000Z',
    validationStatus: 'VALID',
    duplicates: [],
    matchedBy: [],
    fields,
    lines: [],
    issues: [],
    error: null,
    ...extra,
  };
}

const approved = (extra: Partial<WorkInvoice> = {}) =>
  invoice({
    reviewStatus: 'REVIEWED',
    approvalStatus: 'APPROVED',
    dueDate: '2026-12-19',
    ...extra,
  });
const submitted = (extra: Partial<WorkInvoice> = {}) =>
  invoice({ reviewStatus: 'REVIEWED', submittedById: 'other', ...extra });
const copyOf = (decision: 'PENDING' | 'CONFIRMED_DUPLICATE') => [
  { matchedInvoiceId: 'x', kind: 'POTENTIAL' as const, decision },
];
const bank: WorkBankGroup = {
  statementId: 's1',
  statementName: 'nov.csv',
  currency: 'INR',
  rows: 4,
  amount: '900.00',
  oldest: '2026-11-02',
};

const list = (
  invoices: WorkInvoice[],
  role: Role = 'ACCOUNTANT',
  groups: WorkBankGroup[] = [],
) => prioritise({ invoices, bank: groups, actor: actor(role), today: TODAY });
const one = (subject: WorkInvoice, role: Role = 'ACCOUNTANT') =>
  list([subject], role)[0];

describe('prioritise', () => {
  it('orders the worked example of the design', () => {
    const items = list(
      [
        invoice({
          invoiceNumber: 'INV-1063',
          dueDate: '2026-12-28',
          validationStatus: 'INVALID',
          issues: [
            {
              code: 'R',
              severity: 'ERROR',
              status: 'FAILED',
              message: 'The total does not add up',
            },
          ],
        }),
        invoice({ invoiceNumber: 'INV-1057', duplicates: copyOf('PENDING') }),
        approved({ invoiceNumber: 'INV-1031', outstanding: '84000.00' }),
      ],
      'ACCOUNTANT',
      [bank],
    );

    expect(items.map((i) => [i.title, i.level, i.nextStep])).toEqual([
      ['INV-1031', 1, 'Record payment'],
      ['INV-1057', 1, 'Compare and decide'],
      ['INV-1063', 2, 'Fix the invoice'],
      ['4 bank rows unmatched', 4, 'Reconcile'],
    ]);
    expect(items[0].reason).toBe('Approved, overdue by 6 days');
    expect(items[0].href).toMatch(/^\/payments\/new\?invoiceId=/);
    expect(items[2].reason).toBe(
      'Due in 3 days. Cannot be submitted: The total does not add up',
    );
  });

  it('turns the fix into a submission once the check passes', () => {
    expect(one(invoice({ dueDate: '2026-12-28' }))).toMatchObject({
      kind: 'submit',
      level: 2,
      nextStep: 'Submit for approval',
    });
  });

  it('never offers a rejected invoice for resubmission as it stands', () => {
    const rejected = invoice({
      approvalStatus: 'REJECTED',
      dueDate: '2026-12-23',
    });
    expect(one(rejected)).toMatchObject({
      kind: 'review',
      level: 2,
      nextStep: 'Correct it',
      reason: 'Rejected. Overdue by 2 days',
    });
  });

  it('asks for a review first when a field was read with low certainty', () => {
    const unsure = fields.map((f, n) => ({ ...f, reviewRequired: n === 0 }));
    expect(
      one(invoice({ dueDate: '2026-12-28', fields: unsure })),
    ).toMatchObject({ kind: 'review', level: 2 });
  });

  it('counts seven days as due soon and eight as not', () => {
    expect(one(invoice({ dueDate: '2027-01-01' })).level).toBe(2);
    expect(one(invoice({ dueDate: '2027-01-02' })).level).toBe(5);
    expect(one(invoice({ dueDate: null })).level).toBe(5);
  });

  it('keeps an approved invoice off the list until it is overdue', () => {
    expect(list([approved({ dueDate: TODAY })])).toEqual([]);
    expect(list([approved({ dueDate: null })])).toEqual([]);
    expect(list([approved({ paymentStatus: 'PAID' })])).toEqual([]);
    expect(list([approved({ outstanding: '0.00' })])).toEqual([]);
  });

  it('points at what blocks a step', () => {
    expect(one(approved({ vendorId: null }))).toMatchObject({
      kind: 'link_vendor',
      nextStep: 'Link the vendor',
    });
    expect(one(approved({ duplicates: copyOf('PENDING') })).kind).toBe(
      'compare_duplicate',
    );
    expect(one(invoice({ fields: fields.slice(1) }))).toMatchObject({
      kind: 'fix',
      level: 3,
    });
    expect(one(submitted({ validationStatus: null }), 'ADMIN').nextStep).toBe(
      'Run the checks',
    );
    expect(one(submitted({ submittedById: 'me' }), 'ADMIN').nextStep).toBe(
      'Ask another approver',
    );
  });

  it('submits an unvalidated invoice, because submitting runs the checks', () => {
    expect(
      one(invoice({ validationStatus: null, dueDate: '2026-12-26' })).kind,
    ).toBe('submit');
  });

  it('retries a failed reading and ignores one still running', () => {
    const failed = invoice({ processingStatus: 'FAILED', error: 'Blurred' });
    expect(one(failed)).toMatchObject({
      kind: 'retry',
      level: 3,
      reason: 'Blurred',
      amount: null,
    });
    expect(list([invoice({ processingStatus: 'PROCESSING' })])).toEqual([]);
  });

  it('never proposes paying a confirmed copy', () => {
    const copy = approved({ duplicates: copyOf('CONFIRMED_DUPLICATE') });
    expect(list([copy])).toEqual([]);
    expect(one(copy, 'ADMIN').kind).toBe('reopen_duplicate');
    expect(
      one(submitted({ duplicates: copyOf('CONFIRMED_DUPLICATE') }), 'APPROVER')
        .kind,
    ).toBe('reject_duplicate');
  });

  it('shows an approver only what waits for approval', () => {
    const items = list(
      [
        approved(),
        invoice(),
        invoice({ processingStatus: 'FAILED' }),
        submitted({ invoiceNumber: 'WAITING', dueDate: '2026-12-27' }),
      ],
      'APPROVER',
      [bank],
    );
    expect(items.map((i) => [i.title, i.nextStep])).toEqual([
      ['WAITING', 'Approve or reject'],
    ]);
  });

  it('leaves approval off an accountant’s list', () => {
    expect(list([submitted()])).toEqual([]);
  });

  it('never compares amounts of different currencies', () => {
    const items = list([
      approved({ invoiceNumber: 'small-usd', currency: 'USD' }),
      approved({ invoiceNumber: 'big-inr', outstanding: '900.00' }),
      approved({
        invoiceNumber: 'huge-usd',
        currency: 'USD',
        outstanding: '5.00',
      }),
      approved({ invoiceNumber: 'small-inr', outstanding: '2.00' }),
    ]);
    expect(items.map((i) => i.title)).toEqual([
      'big-inr',
      'small-inr',
      'small-usd',
      'huge-usd',
    ]);
  });

  it('breaks a tie by age', () => {
    const items = list([
      approved({ invoiceNumber: 'new', createdAt: '2026-12-10T00:00:00.000Z' }),
      approved({ invoiceNumber: 'old' }),
    ]);
    expect(items.map((i) => i.title)).toEqual(['old', 'new']);
  });
});
