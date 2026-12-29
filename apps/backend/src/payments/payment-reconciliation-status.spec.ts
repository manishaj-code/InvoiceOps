import { Prisma } from '@prisma/client';
import { Money } from '../common/money/money';
import { reconciliationStatus } from './payment.views';

const amount = Money.fromDecimal(new Prisma.Decimal('100.00'));
const match = (status: 'SUGGESTED' | 'CONFIRMED', value: string | null) => ({
  status,
  matchedAmount: value === null ? null : new Prisma.Decimal(value),
});

describe('reconciliationStatus', () => {
  it('is UNMATCHED with no live match', () => {
    expect(reconciliationStatus(amount, [])).toBe('UNMATCHED');
  });

  it('is SUGGESTED when only suggestions exist', () => {
    expect(reconciliationStatus(amount, [match('SUGGESTED', null)])).toBe(
      'SUGGESTED',
    );
  });

  it('is PARTIALLY_MATCHED when confirmed matches cover less than the payment', () => {
    expect(
      reconciliationStatus(amount, [
        match('CONFIRMED', '40.00'),
        match('SUGGESTED', null),
      ]),
    ).toBe('PARTIALLY_MATCHED');
  });

  it('is MATCHED when confirmed matches add up to the payment', () => {
    expect(
      reconciliationStatus(amount, [
        match('CONFIRMED', '40.00'),
        match('CONFIRMED', '60.00'),
      ]),
    ).toBe('MATCHED');
  });

  it('treats a confirmed match without an amount as covering the payment', () => {
    expect(reconciliationStatus(amount, [match('CONFIRMED', null)])).toBe(
      'MATCHED',
    );
  });
});
