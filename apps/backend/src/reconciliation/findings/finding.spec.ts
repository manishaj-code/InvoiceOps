import { Money } from '../../common/money/money';
import type { MatchPayment, MatchTxn } from '../matching/score';
import { categorize, CategoryMatch } from './category';
import { explainUnmatched } from './finding';

const match = (extra: Partial<CategoryMatch> = {}): CategoryMatch => ({
  status: 'SUGGESTED',
  matchClass: 'PROBABLE_MATCH',
  score: 30,
  signals: [],
  withinTolerance: true,
  withoutInvoice: false,
  ...extra,
});

const category = (
  matches: CategoryMatch[],
  reconState: 'SUGGESTED' | 'MATCHED' | 'PARTIALLY_MATCHED' = 'SUGGESTED',
  amount = '-100.00',
) =>
  categorize({
    signedAmount: { toFixed: () => amount },
    reconState,
    matches,
  });

describe('exception category', () => {
  it.each([
    ['EXACT', match({ matchClass: 'EXACT_MATCH' })],
    ['LIKELY', match()],
    ['DATE_MISMATCH', match({ withinTolerance: false })],
    ['MULTIPLE_CANDIDATES', match({ signals: ['ambiguous'] })],
    ['AMOUNT_MISMATCH', match({ matchClass: 'AMOUNT_MISMATCH' })],
    ['PARTIAL', match({ matchClass: 'PARTIAL_MATCH' })],
    ['DUPLICATE', match({ matchClass: 'POSSIBLE_DUPLICATE_PAYMENT' })],
    ['UNMATCHED', match({ status: 'REJECTED' })],
  ])('%s', (code, row) => {
    expect(category([row])).toBe(code);
  });

  it('separates matched rows with and without an invoice, and money in', () => {
    const confirmed = match({ status: 'CONFIRMED' });
    expect(category([confirmed], 'MATCHED')).toBe('MATCHED');
    expect(category([{ ...confirmed, withoutInvoice: true }], 'MATCHED')).toBe(
      'MISSING_INVOICE',
    );
    expect(category([confirmed], 'PARTIALLY_MATCHED')).toBe('PARTIAL');
    expect(category([], 'SUGGESTED', '100.00')).toBe('MONEY_IN');
  });
});

describe('why a debit is unmatched', () => {
  const txn: MatchTxn = {
    id: 't1',
    date: '2026-11-25',
    amount: Money.parse('100.00'),
    currency: 'USD',
    description: 'CARD PURCHASE',
    reference: '',
  };
  const payment: MatchPayment = {
    id: 'p1',
    paymentNumber: 'PAY-000001',
    date: '2026-10-01',
    remaining: Money.parse('100.00'),
    currency: 'USD',
    references: [],
    invoiceNumbers: [],
    vendorName: 'Harbor Cloud',
  };
  const why = (payments: MatchPayment[], rejected: string[] = []) =>
    explainUnmatched(
      txn,
      { payments, rejected: new Set(rejected), matchingRun: true },
      3,
    ).reason;

  it('says there is no payment at all', () => {
    expect(why([])).toContain('No recorded USD payment');
  });

  it('names a same-amount payment that nothing ties to the row', () => {
    expect(why([payment])).toContain('PAY-000001 has the same amount');
    expect(why([payment])).toContain('55 day(s)');
  });

  it('remembers a rejection', () => {
    expect(why([payment], ['p1'])).toContain('rejected');
  });

  it('asks for a new run when a payment would now be suggested', () => {
    expect(why([{ ...payment, date: '2026-11-25' }])).toContain(
      'after the last matching run',
    );
  });

  it('says a match was reversed, not that the payment changed', () => {
    const reason = explainUnmatched(
      txn,
      {
        payments: [{ ...payment, date: '2026-11-25' }],
        rejected: new Set(),
        reversed: new Set(['p1']),
        matchingRun: true,
      },
      3,
    ).reason;
    expect(reason).toBe('The match with PAY-000001 was reversed.');
  });

  it('names the closest payments and their invoices, and why they do not fit', () => {
    const reason = why([
      {
        ...payment,
        id: 'far',
        paymentNumber: 'PAY-000009',
        remaining: Money.parse('900.00'),
      },
      {
        ...payment,
        remaining: Money.parse('120.00'),
        invoiceNumbers: ['HCS-10045'],
      },
    ]);
    expect(reason).toContain(
      'PAY-000001 (Harbor Cloud, invoice HCS-10045): 120.00 USD open, 20.00 more than this row, 55 day(s) apart',
    );
    expect(reason.indexOf('PAY-000001')).toBeLessThan(
      reason.indexOf('PAY-000009'),
    );
  });

  it('names a payment that differs only in currency', () => {
    const reason = why([
      { ...payment, currency: 'INR', invoiceNumbers: ['INV-2026-1234'] },
    ]);
    expect(reason).toContain(
      'PAY-000001 (Harbor Cloud, invoice INV-2026-1234) has the same amount but is in INR, and this row was imported as USD',
    );
  });

  it('says no amount fits', () => {
    expect(why([{ ...payment, remaining: Money.parse('5.00') }])).toContain(
      'No open payment is 100.00 USD',
    );
  });
});
