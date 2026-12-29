import { applySearchRules } from './search-reading';
import { readWithRules } from '../chat/interpreter/rule-interpreter';
import type { InvoiceSearchQuery } from './search.types';

const TODAY = new Date('2026-12-23T10:00:00Z');

const read = (message: string, previous?: InvoiceSearchQuery) => {
  const reading = applySearchRules(
    message,
    readWithRules(message),
    previous,
    TODAY,
  );
  return reading.kind === 'intent'
    ? [reading.intent.name, reading.intent.params]
    : reading.kind;
};

describe('search rules over the rule-based reading', () => {
  // The five questions that used to get an answer ignoring part of them.
  it.each<[string, InvoiceSearchQuery]>([
    ['How many invoices are rejected?', { status: 'rejected' }],
    ['How many invoices are approved?', { status: 'approved' }],
    ['How many invoices are pending approval?', { status: 'pending_approval' }],
    [
      'Show all invoices from Acme Industrial Supplies.',
      { vendor: 'Acme Industrial Supplies' },
    ],
    [
      'Show invoices uploaded this month',
      { period: 'this_month', dateField: 'uploaded' },
    ],
  ])('%s', (message, query) => {
    expect(read(message)).toEqual(['find_invoices', query]);
  });

  it.each<[string, InvoiceSearchQuery]>([
    [
      'Show outstanding invoices in INR only.',
      { payment: 'outstanding', currency: 'INR' },
    ],
    [
      'Find invoices with an amount greater than ₹50,000.',
      { over: '50000.00', currency: 'INR' },
    ],
    ['show invoices under 200 USD', { under: '200.00', currency: 'USD' }],
    [
      'list invoices between 500 and 1,000',
      { atLeast: '500.00', atMost: '1000.00' },
    ],
    ['show invoices over 2 lakh', { over: '200000.00' }],
    ['Which invoices are pending approval?', { status: 'pending_approval' }],
    ['Which invoices are partially paid?', { payment: 'partially_paid' }],
    ['show paid invoices from Globex', { payment: 'paid', vendor: 'Globex' }],
    ['show Globex Traders invoices', { vendor: 'Globex Traders' }],
    ['show acme invoices', { vendor: 'acme' }],
    ['Show all invoices', {}],
    ['show invoices from last month', { period: 'last_month' }],
    [
      'list invoices due this month',
      { period: 'this_month', dateField: 'due' },
    ],
    ['How many invoices have been uploaded?', { dateField: 'uploaded' }],
  ])('%s', (message, query) => {
    expect(read(message)).toEqual(['find_invoices', query]);
  });

  it.each([
    'How many invoices are not approved?',
    'Show pending invoices',
    'show submitted invoices',
    'Show approved and rejected invoices',
    'Show invoices uploaded last week',
    'How much is outstanding over 500?',
    'How much is outstanding in INR and USD?',
    'download the excel of invoices from Acme',
    'show unmatched bank transactions this month',
    'why do invoices from Acme need review',
  ])('asks instead of dropping a filter: %s', (message) => {
    expect(read(message)).toBe('clarify');
  });

  it.each([
    ['How much is outstanding in INR?', 'kpi_outstanding', { currency: 'INR' }],
    ['Show my invoices', 'show_invoices', {}],
    ['show me all of my latest invoices', 'show_invoices', {}],
    ['How much is outstanding?', 'kpi_outstanding', {}],
    ['Which invoices are overdue?', 'kpi_overdue', {}],
    [
      'Show total invoice value for December 2026.',
      'kpi_invoice_totals',
      { period: '2026-12' },
    ],
    [
      'How much do we owe Acme Industrial Supplies?',
      'kpi_outstanding',
      { vendor: 'Acme Industrial Supplies' },
    ],
    ['Why do my invoices need review?', 'explain_review', {}],
    ['submit INV-1 for approval', 'submit_invoice', { invoice: 'INV-1' }],
    ['Show my bank statement', 'show_reconciliation', {}],
  ])('leaves "%s" as %s', (message, name, params) => {
    expect(read(message)).toEqual([name, params]);
  });

  it.each([
    ['Has it been approved?', { aspect: 'status' }],
    ['What is its payment status?', { aspect: 'payment' }],
    ['Who is the vendor of this invoice? show it', { aspect: 'vendor' }],
    [
      'Has invoice INV-0432 been uploaded?',
      { invoice: 'INV-0432', aspect: 'status' },
    ],
    [
      'What is the total amount of invoice INV-0432?',
      { invoice: 'INV-0432', aspect: 'amount' },
    ],
    [
      'What is the GST amount of INV-0432?',
      { invoice: 'INV-0432', aspect: 'tax' },
    ],
    ['Who approved this invoice?', { aspect: 'approver' }],
    [
      'How much is outstanding on INV-0432?',
      { invoice: 'INV-0432', aspect: 'outstanding' },
    ],
    ['Is it reconciled?', { aspect: 'reconciliation' }],
    ['What is the due date of this invoice?', { aspect: 'due_date' }],
    ['What is the ship-to address of it?', { aspect: 'ship_to' }],
    ['Show the line items of this invoice', { aspect: 'lines' }],
    ['Show invoice INV-0432', { invoice: 'INV-0432', aspect: 'overview' }],
  ])('reads a question about one invoice: %s', (message, params) => {
    expect(read(message)).toEqual(['invoice_detail', params]);
  });

  it('builds on the previous search', () => {
    const previous: InvoiceSearchQuery = { vendor: 'Globex', page: '2' };
    expect(read('next page', previous)).toEqual([
      'find_invoices',
      { vendor: 'Globex', page: '3' },
    ]);
    expect(read('only the approved ones', previous)).toEqual([
      'find_invoices',
      { vendor: 'Globex', status: 'approved' },
    ]);
    expect(read('and in INR', previous)).toEqual([
      'find_invoices',
      { vendor: 'Globex', currency: 'INR' },
    ]);
  });
});
