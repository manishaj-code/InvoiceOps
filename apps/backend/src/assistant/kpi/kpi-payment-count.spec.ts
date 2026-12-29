// One payment split over several invoices is one payment in every figure (finding of the
// 2026-12-25 end-to-end run: monthly trends counted allocations).
import { Money } from '../../common/money/money';
import { paymentEntries, type PaidAllocation } from './kpi-settlement.service';

const allocation = (
  id: string,
  paymentNumber: string,
  amount: string,
): PaidAllocation => ({
  id,
  invoiceId: `invoice-${id}`,
  invoiceNumber: id,
  vendorName: 'Acme',
  paymentNumber,
  paymentDate: new Date('2026-12-20T00:00:00Z'),
  currency: 'USD',
  amount: Money.parse(amount),
});

describe('paymentEntries', () => {
  it('counts each payment once and keeps every amount', () => {
    const entries = paymentEntries([
      allocation('a', 'PAY-1', '100.00'),
      allocation('b', 'PAY-1', '50.00'),
      allocation('c', 'PAY-2', '25.00'),
    ]);

    expect(entries.map((entry) => entry.count)).toEqual([1, 0, 1]);
    expect(entries.map((entry) => entry.amount.toString())).toEqual([
      '100.00',
      '50.00',
      '25.00',
    ]);
  });
});
