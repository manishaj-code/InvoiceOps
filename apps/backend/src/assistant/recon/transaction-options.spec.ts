import { Money } from '../../common/money/money';
import {
  CREDIT_REASON,
  NO_INVOICE_REASON,
  PAYMENT_EXISTS_REASON,
  toCardRow,
  type OpenPayment,
  type PayableOption,
} from './transaction-options';

type View = Parameters<typeof toCardRow>[0];

const view = (over: Partial<View> = {}): View => ({
  id: 't1',
  rowNumber: 1,
  txnDate: '2026-03-05',
  description: 'Acme invoice INV-9',
  reference: null,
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

const invoice = (over: Partial<PayableOption> = {}): PayableOption => ({
  id: 'i1',
  invoiceNumber: 'INV-9',
  vendorId: 'v1',
  vendorName: 'Acme',
  currency: 'USD',
  outstanding: Money.parse('300.00'),
  dates: ['2026-03-01'],
  ...over,
});

const recorded = (over: Partial<OpenPayment> = {}): OpenPayment => ({
  id: 'p1',
  paymentNumber: 'PAY-1',
  vendorId: 'v1',
  currency: 'USD',
  unmatched: Money.parse('500.00'),
  unallocated: Money.parse('500.00'),
  vendorName: 'Acme',
  invoices: [],
  ...over,
});

describe('toCardRow', () => {
  it('offers a payment for an approved invoice, never more than it owes', () => {
    const row = toCardRow(view(), [invoice()], [], 3);

    expect(row.invoiceOptions).toMatchObject([
      { invoiceId: 'i1', outstanding: '300.00', apply: '300.00' },
    ]);
    expect(row.manualReason).toBeNull();
  });

  it('offers no second payment when one of that amount is waiting to be matched', () => {
    const row = toCardRow(view(), [invoice()], [recorded()], 3);

    expect(row.invoiceOptions).toEqual([]);
    expect(row.manualReason).toBe(PAYMENT_EXISTS_REASON);
    expect(row.manualOptions).toMatchObject([
      { paymentId: 'p1', amount: '500.00' },
    ]);
  });

  it('leaves another currency and unrelated invoices to a person', () => {
    const row = toCardRow(
      view(),
      [
        invoice({ currency: 'EUR' }),
        invoice({ invoiceNumber: 'X-1', vendorName: 'Other' }),
      ],
      [],
      3,
    );

    expect(row.manualReason).toBe(NO_INVOICE_REASON);
  });

  it('offers nothing on money received', () => {
    const row = toCardRow(
      view({ signedAmount: '10.00', creditForReview: true }),
      [invoice()],
      [],
      3,
    );

    expect(row).toMatchObject({
      isCredit: true,
      amount: '10.00',
      invoiceOptions: [],
      manualReason: CREDIT_REASON,
    });
  });
});
