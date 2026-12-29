import { AppException } from '../common/exceptions/app.exception';
import { Money } from '../common/money/money';
import {
  assertMayReverse,
  assertPayable,
  assertPositive,
  assertWithinPayment,
  PayableInvoice,
  splitAllocation,
} from './allocation-rules';

const money = (value: string) => Money.parse(value);
const codeOf = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    return (error as AppException).code;
  }
  return null;
};

const invoice: PayableInvoice = {
  invoiceNumber: 'INV-1',
  vendorId: 'v1',
  currency: 'USD',
  processingStatus: 'SUCCEEDED',
  approvalStatus: 'APPROVED',
  paymentStatus: 'UNPAID',
  totalAmount: '100.00',
};
const payment = { currency: 'USD', vendorId: 'v1' };

describe('assertPayable', () => {
  it('accepts an approved invoice of the same vendor and currency', () => {
    expect(codeOf(() => assertPayable(invoice, payment))).toBeNull();
    expect(
      codeOf(() => assertPayable({ ...invoice, vendorId: null }, payment)),
    ).toBeNull();
  });

  it.each([
    [{ approvalStatus: 'PENDING' as const }],
    [{ approvalStatus: 'REJECTED' as const }],
    [{ processingStatus: 'FAILED' as const }],
    [{ paymentStatus: 'VOID' as const }],
    [{ totalAmount: null }],
    [{ vendorId: 'v2' }],
  ])('refuses %o', (change) => {
    expect(
      codeOf(() => assertPayable({ ...invoice, ...change }, payment)),
    ).toBe('INVOICE_NOT_PAYABLE');
  });

  it('refuses another currency', () => {
    expect(
      codeOf(() => assertPayable({ ...invoice, currency: 'INR' }, payment)),
    ).toBe('CURRENCY_MISMATCH');
  });
});

describe('amount limits', () => {
  it('refuses zero', () => {
    expect(codeOf(() => assertPositive(money('0.00')))).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('adds cents exactly against the payment amount', () => {
    const total = money('0.30');
    expect(
      codeOf(() => assertWithinPayment(total, money('0.10'), money('0.20'))),
    ).toBeNull();
    expect(
      codeOf(() => assertWithinPayment(total, money('0.10'), money('0.21'))),
    ).toBe('ALLOCATION_EXCEEDS_PAYMENT');
  });
});

describe('splitAllocation', () => {
  const view = (parts: ReturnType<typeof splitAllocation>) =>
    parts.map((p) => [p.amount.toString(), p.isOverpaymentCredit]);

  it('keeps an amount within the outstanding balance whole', () => {
    expect(view(splitAllocation(money('400'), money('1000'), {}))).toEqual([
      ['400.00', false],
    ]);
  });

  it('refuses a surplus without the flag or without a reason', () => {
    expect(
      codeOf(() => splitAllocation(money('100.01'), money('100'), {})),
    ).toBe('ALLOCATION_EXCEEDS_OUTSTANDING');
    expect(
      codeOf(() =>
        splitAllocation(money('101'), money('100'), { allowOverpayment: true }),
      ),
    ).toBe('VALIDATION_FAILED');
  });

  it('records only the surplus as overpayment credit', () => {
    const options = { allowOverpayment: true, reason: 'bank rounding' };
    expect(view(splitAllocation(money('120'), money('100'), options))).toEqual([
      ['100.00', false],
      ['20.00', true],
    ]);
    expect(view(splitAllocation(money('5'), money('-3'), options))).toEqual([
      ['5.00', true],
    ]);
  });
});

describe('assertMayReverse', () => {
  const entry = {
    createdById: 'u1',
    createdAt: new Date('2026-12-17T01:00:00Z'),
  };
  const sameDay = new Date('2026-12-17T23:00:00Z');
  const nextDay = new Date('2026-12-18T00:01:00Z');
  const accountant = { userId: 'u1', role: 'ACCOUNTANT' as const };

  it('limits an accountant to their own entry on the day', () => {
    expect(
      codeOf(() => assertMayReverse(accountant, entry, sameDay)),
    ).toBeNull();
    expect(codeOf(() => assertMayReverse(accountant, entry, nextDay))).toBe(
      'FORBIDDEN',
    );
    expect(
      codeOf(() =>
        assertMayReverse({ ...accountant, userId: 'u2' }, entry, sameDay),
      ),
    ).toBe('FORBIDDEN');
  });

  it('lets an administrator reverse anything', () => {
    expect(
      codeOf(() =>
        assertMayReverse({ userId: 'x', role: 'ADMIN' }, entry, nextDay),
      ),
    ).toBeNull();
  });
});
