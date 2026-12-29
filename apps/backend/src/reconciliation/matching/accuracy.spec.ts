// Cases where the engine could mislead a person: look-alike identifiers, ties
// presented as certain, and payments that only add up together.
import { Money } from '../../common/money/money';
import { MatchPayment, MatchTxn, scoreCandidate } from './score';
import { suggest, SuggestInput } from './suggest';

const txn = (
  id: string,
  amount: string,
  extra: Partial<MatchTxn> = {},
): MatchTxn => ({
  id,
  date: '2026-11-25',
  amount: Money.parse(amount),
  currency: 'USD',
  description: 'ACH TRANSFER',
  reference: '',
  ...extra,
});

const payment = (
  id: string,
  remaining: string,
  extra: Partial<MatchPayment> = {},
): MatchPayment => ({
  id,
  paymentNumber: id.toUpperCase(),
  date: '2026-11-25',
  remaining: Money.parse(remaining),
  currency: 'USD',
  references: [],
  invoiceNumbers: [],
  vendorName: 'Harbor Cloud',
  ...extra,
});

const run = (input: Partial<SuggestInput>) =>
  suggest({
    transactions: [],
    payments: [],
    settled: [],
    rejected: new Set<string>(),
    toleranceDays: 3,
    ...input,
  });

const hits = (description: string, invoiceNumber: string) =>
  scoreCandidate(
    txn('t1', '1.00', { description }),
    payment('p1', '2.00', { invoiceNumbers: [invoiceNumber] }),
    3,
  ).invoiceHit;

describe('identifiers in bank text', () => {
  it.each([
    ['PAID INV-1001', 'INV-100'],
    ['PAID XINV-100', 'INV-100'],
    ['REF 41234', '1234'],
  ])('does not find %s as %s', (text, number) => {
    expect(hits(text, number)).toBe(false);
  });

  it.each([
    ['PAID INV-100', 'INV-100'],
    ['NEFT/inv 100/ACME', 'INV-100'],
    ['PAID INV100', 'INV-100'],
  ])('finds %s as %s', (text, number) => {
    expect(hits(text, number)).toBe(true);
  });
});

describe('several candidates', () => {
  it('never calls one of two equally good payments exact', () => {
    const results = run({
      transactions: [txn('t1', '600.00', { reference: 'RENT-NOV' })],
      payments: [
        payment('p1', '600.00', { references: ['RENT-NOV'] }),
        payment('p2', '600.00', { references: ['RENT-NOV'] }),
      ],
    });
    expect(results.map((r) => r.matchClass)).toEqual([
      'PROBABLE_MATCH',
      'PROBABLE_MATCH',
    ]);
    expect(results[0].reasons.at(-1)?.signal).toBe('ambiguous');
  });

  it('never calls one payment exact for two bank rows', () => {
    const results = run({
      transactions: [
        txn('t1', '600.00', { reference: 'ACH-1' }),
        txn('t2', '600.00', { reference: 'ACH-1', date: '2026-12-20' }),
      ],
      payments: [payment('p1', '600.00', { references: ['ACH-1'] })],
    });
    expect(results.filter((r) => r.matchClass === 'EXACT_MATCH')).toEqual([]);
  });

  it('suggests payments that together make up one debit', () => {
    const results = run({
      transactions: [txn('t1', '900.00', { description: 'NEFT HARBOR CLOUD' })],
      payments: [payment('p1', '600.00'), payment('p2', '300.00')],
    });
    expect(
      results.map((r) => [r.paymentId, r.matchClass, r.amount?.toString()]),
    ).toEqual([
      ['p1', 'PROBABLE_MATCH', '600.00'],
      ['p2', 'PROBABLE_MATCH', '300.00'],
    ]);
    expect(results[0].reasons.at(-1)).toMatchObject({ signal: 'combined' });
  });

  it('suggests no combination when two sets of payments would fit', () => {
    const results = run({
      transactions: [txn('t1', '900.00', { description: 'NEFT HARBOR CLOUD' })],
      payments: [
        payment('p1', '600.00'),
        payment('p2', '300.00'),
        payment('p3', '300.00'),
      ],
    });
    expect(results).toEqual([]);
  });
});

describe('reasons', () => {
  it('states the exact amount difference and both dates', () => {
    const { reasons } = scoreCandidate(
      txn('t1', '350.00', { date: '2026-11-27' }),
      payment('p1', '600.00'),
      3,
    );
    const detail = (signal: string) =>
      reasons.find((r) => r.signal === signal)!.detail;
    expect(detail('amount')).toContain('250.00 USD less');
    expect(detail('date')).toContain('2026-11-27');
    expect(detail('date')).toContain('2026-11-25');
    expect(reasons.map((r) => r.max)).toEqual([40, 20, 25, 10, 5]);
  });
});
