import { Money } from '../common/money/money';
import { computePaymentStatus } from './payment-status';

const m = (value: string) => Money.parse(value);

describe('computePaymentStatus', () => {
  it.each([
    ['100.00', '0', [], 'UNPAID', '100.00'],
    ['100.00', '40.00', [], 'PARTIALLY_PAID', '60.00'],
    ['100.00', '100.00', [], 'PAID', '0.00'],
    ['100.00', '100.01', [], 'OVERPAID', '-0.01'],
    ['100.00', '90.00', ['10.00'], 'PAID', '0.00'],
    ['100.00', '0', ['25.00'], 'PARTIALLY_PAID', '75.00'],
    ['100.00', '0', ['-5.00'], 'UNPAID', '105.00'],
    ['0.30', '0.10', ['0.20'], 'PAID', '0.00'],
  ])(
    'total %s, allocated %s, adjustments %j',
    (total, allocated, adjustments, status, outstanding) => {
      const result = computePaymentStatus(
        m(total),
        m(allocated),
        adjustments.map(m),
      );

      expect(result.status).toBe(status);
      expect(result.outstanding?.toString()).toBe(outstanding);
    },
  );

  it('stays unpaid with no outstanding amount when the total is unknown', () => {
    expect(computePaymentStatus(null, m('0'))).toEqual({
      outstanding: null,
      status: 'UNPAID',
    });
  });
});
