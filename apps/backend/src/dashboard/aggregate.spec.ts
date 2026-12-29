import { Prisma } from '@prisma/client';
import { monthlySeries, OTHER_VENDORS, topVendors } from './aggregate';

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const decimal = (value: string) => new Prisma.Decimal(value);

describe('monthlySeries', () => {
  it('fills empty months and keeps currencies apart across a year end', () => {
    const series = monthlySeries([
      {
        invoiceDate: day('2027-01-05'),
        currency: 'USD',
        count: 1,
        total: decimal('0.20'),
      },
      {
        invoiceDate: day('2026-11-30'),
        currency: 'USD',
        count: 2,
        total: decimal('0.10'),
      },
      {
        invoiceDate: day('2026-11-01'),
        currency: 'INR',
        count: 1,
        total: decimal('5'),
      },
    ]);

    expect(series).toEqual([
      {
        month: '2026-11',
        count: 3,
        amounts: [
          { currency: 'INR', amount: '5.00' },
          { currency: 'USD', amount: '0.10' },
        ],
      },
      { month: '2026-12', count: 0, amounts: [] },
      {
        month: '2027-01',
        count: 1,
        amounts: [{ currency: 'USD', amount: '0.20' }],
      },
    ]);
  });

  it('is empty without data', () => {
    expect(monthlySeries([])).toEqual([]);
  });
});

describe('topVendors', () => {
  const row = (name: string, amount: string, currency = 'USD') => ({
    vendorId: name,
    name,
    currency,
    amount,
    count: 1,
  });

  it('ranks by exact amount and folds the tail per currency', () => {
    const result = topVendors(
      [
        row('a', '10.00'),
        row('b', '30.00'),
        row('c', '0.10'),
        row('d', '0.20'),
        row('e', '1.00', 'INR'),
      ],
      3,
    );

    expect(result.map((r) => [r.currency, r.name, r.amount, r.count])).toEqual([
      ['INR', 'e', '1.00', 1],
      ['USD', 'b', '30.00', 1],
      ['USD', 'a', '10.00', 1],
      ['USD', OTHER_VENDORS, '0.30', 2],
    ]);
  });
});
