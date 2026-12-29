import type { AssistantInvoice } from '../assistant.types';
import { answerFor } from './detail-answer';
import type { DetailRecords } from './detail.types';

const invoice = (over: Partial<AssistantInvoice> = {}): AssistantInvoice =>
  ({
    invoiceId: 'i',
    fileName: 'a.pdf',
    invoiceNumber: 'INV-1',
    vendorName: 'Acme',
    currency: 'INR',
    subtotal: '100.00',
    taxTotal: '18.00',
    totalAmount: '118.00',
    dueDate: '2026-01-31',
    displayStatus: 'APPROVED',
    paymentStatus: 'UNPAID',
    finished: true,
    error: null,
    fields: [
      { fieldKey: 'tax.cgst', value: '9.00' },
      { fieldKey: 'tax.cgst.rate', value: '9%' },
    ],
    lines: [],
    ...over,
  }) as unknown as AssistantInvoice;

const records = (over: Partial<DetailRecords> = {}): DetailRecords => ({
  approvals: [],
  duplicates: [],
  payments: null,
  matches: null,
  mentions: null,
  ...over,
});

const answer = (
  aspect: Parameters<typeof answerFor>[0],
  over: Partial<AssistantInvoice> = {},
  from: Partial<DetailRecords> = {},
) =>
  answerFor(aspect, {
    ...records(from),
    invoice: invoice(over),
    today: '2026-02-01',
  });

describe('detail answers', () => {
  it('copies the tax and its components', () => {
    expect(answer('tax')).toBe(
      'The tax on INV-1 is INR 18.00 (CGST at 9%: INR 9.00).',
    );
    expect(answer('tax', { taxTotal: null, fields: [] })).toBe(
      'No tax amount was read from INV-1.',
    );
  });

  it('calls an approved unpaid invoice overdue only after its due date', () => {
    expect(answer('due_date')).toContain('is overdue');
    expect(answer('due_date', { paymentStatus: 'PAID' })).not.toContain(
      'overdue',
    );
    expect(answer('due_date', { dueDate: null })).toBe(
      'No due date was read from INV-1.',
    );
  });

  it('names the latest approver, and nobody when not approved', () => {
    const approvals = [
      {
        action: 'APPROVED',
        by: 'Priya',
        comment: null,
        at: '2026-01-05T10:00Z',
      },
    ];
    expect(answer('approver', {}, { approvals })).toBe(
      'INV-1 was approved by Priya on 2026-01-05.',
    );
    // Reopened after that approval: it is no longer approved.
    expect(
      answer('approver', { displayStatus: 'NEEDS_REVIEW' }, { approvals }),
    ).toBe('INV-1 has not been approved.');
  });

  it('says what the role cannot see instead of saying there is nothing', () => {
    expect(answer('outstanding')).toBe('Your role cannot see payment records.');
    expect(answer('payment')).toContain('cannot see payment records');
    expect(answer('reconciliation')).toBe(
      'Your role cannot see bank reconciliation.',
    );
  });

  it('does not answer from an invoice that was not extracted', () => {
    expect(answer('amount', { error: 'Unreadable file' })).toBe(
      'INV-1 could not be extracted: Unreadable file',
    );
    expect(answer('amount', { finished: false })).toBe(
      'INV-1 is still being processed.',
    );
  });

  it('reports a ship-to address only when the document has one', () => {
    expect(answer('ship_to')).toBe('No ship-to address was read from INV-1.');
    expect(
      answer('ship_to', {
        fields: [
          { fieldKey: 'customer.shipToAddress', value: '12 Dock Road' },
        ] as unknown as AssistantInvoice['fields'],
      }),
    ).toBe('INV-1 ships to: 12 Dock Road.');
  });
});
