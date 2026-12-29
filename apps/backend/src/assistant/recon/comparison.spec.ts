import { Money } from '../../common/money/money';
import { AppException } from '../../common/exceptions/app.exception';
import { compareRow } from './comparison';
import type { InvoicePosition } from './invoice-position';
import { splitAcross } from './split';
import type { OpenPayment, TxnView } from './transaction-options';

const view = (over: Partial<TxnView> = {}): TxnView => ({
  id: 't1',
  rowNumber: 1,
  txnDate: '2026-03-05',
  description: 'Acme INV-9',
  reference: 'BANKREF1',
  externalTxnId: null,
  debit: '500.00',
  credit: null,
  signedAmount: '-500.00',
  currency: 'USD',
  reconState: 'UNMATCHED',
  matchedAmount: '0.00',
  unmatchedAmount: '500.00',
  creditForReview: false,
  matches: [],
  ...over,
});

const invoice = (over: Partial<InvoicePosition> = {}): InvoicePosition => ({
  id: 'i1',
  invoiceNumber: 'INV-9',
  vendorId: 'v1',
  vendorName: 'Acme',
  currency: 'USD',
  total: Money.parse('300.00'),
  allocated: Money.zero(),
  outstanding: Money.parse('300.00'),
  paymentStatus: 'UNPAID',
  approvalStatus: 'APPROVED',
  invoiceDate: '2026-03-01',
  dueDate: null,
  allocations: [],
  notPayable: null,
  ...over,
});

const payment = (over: Partial<OpenPayment> = {}): OpenPayment => ({
  id: 'p1',
  paymentNumber: 'PAY-1',
  vendorId: 'v1',
  vendorName: 'Acme',
  currency: 'USD',
  unmatched: Money.parse('200.00'),
  unallocated: Money.zero(),
  invoices: [{ id: 'i1', invoiceNumber: 'INV-9' }],
  ...over,
});

const compare = (
  row = view(),
  target = invoice(),
  payments: OpenPayment[] = [],
) => compareRow({ view: row, payments, toleranceDays: 3 }, target);

const check = (result: ReturnType<typeof compare>, label: string) =>
  result.checks.find((c) => c.label === label);

describe('compareRow', () => {
  it('shows the difference and applies no more than is owed', () => {
    const result = compare();

    expect(result).toMatchObject({
      canRecord: true,
      blocked: null,
      proposed: '300.00',
      difference: '200.00',
      outstanding: '300.00',
    });
    expect(check(result, 'invoiceNumber')?.matched).toBe(true);
    expect(check(result, 'amount')?.detail).toBe(
      'Bank 500.00, outstanding 300.00 USD',
    );
  });

  it('never matches across currencies', () => {
    const result = compare(view(), invoice({ currency: 'EUR' }), [payment()]);

    expect(result).toMatchObject({
      canRecord: false,
      proposed: null,
      difference: null,
    });
    expect(result.blocked).toContain('Different currencies');
    expect(check(result, 'currency')?.matched).toBe(false);
  });

  it('refuses an unapproved invoice', () => {
    const result = compare(view(), invoice({ notPayable: 'is not approved' }));

    expect(result.blocked).toBe('The invoice is not approved.');
    expect(result.canRecord).toBe(false);
  });

  it('offers the recorded payment of the invoice for matching by hand', () => {
    const result = compare(view(), invoice(), [payment()]);

    expect(result.manualOptions).toMatchObject([
      { paymentId: 'p1', amount: '200.00', invoiceNumbers: ['INV-9'] },
    ]);
  });

  it('does not offer the payment of another invoice of the same vendor', () => {
    const other = payment({
      unmatched: Money.parse('900.00'),
      invoices: [{ id: 'i9', invoiceNumber: 'INV-99' }],
    });

    expect(compare(view(), invoice(), [other]).manualOptions).toEqual([]);
  });

  it('records no second payment while one of that amount waits', () => {
    const result = compare(view(), invoice(), [
      payment({ unmatched: Money.parse('500.00'), invoices: [] }),
    ]);

    expect(result.canRecord).toBe(false);
    expect(result.blocked).toContain('no second payment');
  });

  it('offers nothing on money received', () => {
    const result = compare(
      view({ creditForReview: true, signedAmount: '500.00' }),
      invoice(),
      [payment()],
    );

    expect(result.canRecord).toBe(false);
    expect(result.manualOptions).toEqual([]);
  });
});

describe('splitAcross', () => {
  const second = invoice({
    id: 'i2',
    invoiceNumber: 'INV-10',
    outstanding: Money.parse('400.00'),
  });

  it('fills the invoices in order and leaves the rest unapplied', () => {
    const { lines, leftover } = splitAcross(Money.parse('500.00'), 'USD', [
      invoice(),
      second,
    ]);

    expect(lines.map((l) => l.amount.toString())).toEqual(['300.00', '200.00']);
    expect(leftover.toString()).toBe('0.00');
    expect(
      splitAcross(Money.parse('900.00'), 'USD', [
        invoice(),
        second,
      ]).leftover.toString(),
    ).toBe('200.00');
  });

  it.each<[string, string, InvoicePosition[]]>([
    ['an invoice would get nothing', '300.00', [invoice(), second]],
    ['two vendors', '900.00', [invoice(), { ...second, vendorId: 'v2' }]],
    ['another currency', '900.00', [{ ...second, currency: 'EUR' }]],
    ['not approved', '900.00', [{ ...second, notPayable: 'is not approved' }]],
    ['nothing owed', '900.00', [{ ...second, outstanding: Money.zero() }]],
  ])('refuses when %s', (_why, amount, invoices) => {
    expect(() => splitAcross(Money.parse(amount), 'USD', invoices)).toThrow(
      AppException,
    );
  });
});
