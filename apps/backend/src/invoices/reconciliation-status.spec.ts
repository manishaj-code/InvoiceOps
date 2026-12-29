import { PaymentStatus, Prisma } from '@prisma/client';
import { reconciliationStatus } from './reconciliation-status';

const allocation = (amount: string, ...matched: (string | null)[]) => ({
  payment: {
    amount: new Prisma.Decimal(amount),
    matches: matched.map((value) => ({
      matchedAmount: value === null ? null : new Prisma.Decimal(value),
    })),
  },
});

const status = (
  paymentStatus: PaymentStatus,
  ...allocations: ReturnType<typeof allocation>[]
) => reconciliationStatus({ paymentStatus, allocations });

describe('reconciliationStatus', () => {
  it('is not reconciled without a payment or a confirmed match', () => {
    expect(status('UNPAID')).toBe('NOT_RECONCILED');
    expect(status('PAID', allocation('100.00'))).toBe('NOT_RECONCILED');
    expect(status('PAID', allocation('100.00', null))).toBe('NOT_RECONCILED');
  });

  it('is reconciled when a settled invoice has every payment matched', () => {
    expect(status('PAID', allocation('100.00', '100.00'))).toBe('RECONCILED');
    expect(status('PAID', allocation('100.00', '60.00', '40.00'))).toBe(
      'RECONCILED',
    );
    expect(status('OVERPAID', allocation('120.00', '120.00'))).toBe(
      'RECONCILED',
    );
  });

  it('is partly reconciled while a payment or the invoice is still open', () => {
    expect(status('PAID', allocation('100.00', '99.99'))).toBe(
      'PARTIALLY_RECONCILED',
    );
    expect(
      status('PAID', allocation('60.00', '60.00'), allocation('40.00')),
    ).toBe('PARTIALLY_RECONCILED');
    expect(status('PARTIALLY_PAID', allocation('50.00', '50.00'))).toBe(
      'PARTIALLY_RECONCILED',
    );
  });
});
