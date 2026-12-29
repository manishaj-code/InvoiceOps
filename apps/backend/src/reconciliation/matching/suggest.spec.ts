// TC-REC-01..06, 08, 13 (docs/23) on the pure engine.
import { Money } from '../../common/money/money';
import { classify, MatchPayment, MatchTxn, scoreCandidate } from './score';
import { pairKey, SettledTxn, suggest, SuggestInput } from './suggest';

const TOLERANCE = 3;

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
  date: '2026-11-25',
  remaining: Money.parse(remaining),
  currency: 'USD',
  references: ['ACH-DEMO-1'],
  invoiceNumbers: ['INV-900'],
  vendorName: 'Harbor Cloud Services',
  ...extra,
});

const run = (input: Partial<SuggestInput>) =>
  suggest({
    transactions: [],
    payments: [],
    settled: [],
    rejected: new Set<string>(),
    toleranceDays: TOLERANCE,
    ...input,
  });

const only = (t: MatchTxn, p: MatchPayment) =>
  run({ transactions: [t], payments: [p] }).map((s) => s.matchClass);

describe('matching engine', () => {
  it('TC-REC-01 reference and amount are an exact match', () => {
    const [result] = run({
      transactions: [txn('t1', '600.00', { reference: 'ach demo 1' })],
      payments: [payment('p1', '600.00')],
    });
    expect(result).toMatchObject({
      matchClass: 'EXACT_MATCH',
      paymentId: 'p1',
      score: 70,
    });
    expect(result.amount?.toString()).toBe('600.00');
    expect(
      result.reasons.filter((r) => r.matched).map((r) => r.signal),
    ).toEqual(['reference', 'amount', 'date']);
  });

  it('TC-REC-02 equal amount within the date tolerance is probable', () => {
    const t = txn('t1', '600.00', { date: '2026-11-27' });
    expect(only(t, payment('p1', '600.00'))).toEqual(['PROBABLE_MATCH']);
  });

  it('suggests nothing for an equal amount far away in time with no other signal', () => {
    const t = txn('t1', '600.00', { date: '2026-12-20' });
    expect(only(t, payment('p1', '600.00'))).toEqual([]);
  });

  it('suggests an equal amount naming the invoice even when the dates are far apart', () => {
    const t = txn('t1', '600.00', {
      date: '2026-12-20',
      description: 'NEFT INV-900',
    });
    const [result] = run({
      transactions: [t],
      payments: [payment('p1', '600.00')],
    });
    expect(result.matchClass).toBe('PROBABLE_MATCH');
    expect(result.reasons.find((r) => r.signal === 'date')?.matched).toBe(
      false,
    );
  });

  it('suggests an equal amount naming the vendor even when the dates are far apart', () => {
    const t = txn('t1', '600.00', {
      date: '2026-12-20',
      description: 'NEFT HARBOR CLOUD',
    });
    expect(only(t, payment('p1', '600.00'))).toEqual(['PROBABLE_MATCH']);
  });

  it('suggests nothing for a different amount that only names the vendor', () => {
    const t = txn('t1', '601.00', { description: 'NEFT HARBOR CLOUD' });
    expect(only(t, payment('p1', '600.00'))).toEqual([]);
  });

  it('TC-REC-03 a smaller debit naming the payment is partial', () => {
    const [result] = run({
      transactions: [txn('t1', '350.00', { reference: 'ACH-DEMO-1' })],
      payments: [payment('p1', '600.00')],
    });
    expect(result.matchClass).toBe('PARTIAL_MATCH');
    expect(result.amount?.toString()).toBe('350.00');
  });

  it('TC-REC-04 no candidate yields no suggestion', () => {
    expect(only(txn('t1', '18.40'), payment('p1', '600.00'))).toEqual([]);
  });

  it('TC-REC-05 a larger debit naming the payment is an amount mismatch', () => {
    const t = txn('t1', '650.00', { description: 'PAID INV-900' });
    expect(only(t, payment('p1', '600.00'))).toEqual(['AMOUNT_MISMATCH']);
  });

  it('TC-REC-06 the same debit twice flags the second as a possible duplicate', () => {
    const results = run({
      transactions: [
        txn('t1', '600.00', { reference: 'ACH-DEMO-1' }),
        txn('t2', '600.00', { reference: 'ACH-DEMO-1' }),
      ],
      payments: [payment('p1', '600.00')],
    });
    expect(results.map((r) => [r.bankTransactionId, r.matchClass])).toEqual([
      ['t1', 'EXACT_MATCH'],
      ['t2', 'POSSIBLE_DUPLICATE_PAYMENT'],
    ]);
  });

  it('flags a debit repeating one that is already confirmed', () => {
    const settled: SettledTxn = {
      ...txn('t0', '600.00', { reference: 'ACH-DEMO-1' }),
      paymentIds: ['p1'],
    };
    const [result] = run({
      transactions: [txn('t1', '600.00', { reference: 'ACH-DEMO-1' })],
      payments: [payment('p1', '0.00')],
      settled: [settled],
    });
    expect(result.matchClass).toBe('POSSIBLE_DUPLICATE_PAYMENT');
    expect(result.amount).toBeNull();
    expect(result.reasons.at(-1)?.signal).toBe('duplicate');
  });

  it('flags a debit naming a payment the bank has already settled', () => {
    const t = txn('t1', '600.00', {
      reference: 'ACH-DEMO-1',
      date: '2026-12-09',
    });
    expect(only(t, payment('p1', '0.00'))).toEqual([
      'POSSIBLE_DUPLICATE_PAYMENT',
    ]);
  });

  it('TC-REC-08 a rejected pair is not suggested again', () => {
    const results = run({
      transactions: [txn('t1', '600.00', { reference: 'ACH-DEMO-1' })],
      payments: [payment('p1', '600.00')],
      rejected: new Set([pairKey('t1', 'p1')]),
    });
    expect(results).toEqual([]);
  });

  it('TC-REC-13 never suggests across currencies', () => {
    const t = txn('t1', '600.00', { reference: 'ACH-DEMO-1', currency: 'INR' });
    expect(only(t, payment('p1', '600.00'))).toEqual([]);
  });

  it('keeps at most three suggestions, strongest first', () => {
    const results = run({
      transactions: [txn('t1', '600.00', { reference: 'ACH-DEMO-1' })],
      payments: [
        payment('p1', '600.00', { references: [] }),
        payment('p2', '600.00'),
        payment('p3', '600.00', { references: [] }),
        payment('p4', '600.00', { references: [] }),
      ],
    });
    expect(results).toHaveLength(3);
    expect(results[0]).toMatchObject({
      paymentId: 'p2',
      matchClass: 'EXACT_MATCH',
    });
  });

  it('ignores identifiers too short to mean anything, and generic vendor words', () => {
    const candidate = scoreCandidate(
      txn('t1', '1.00', { description: 'CLOUD SERVICES 12' }),
      payment('p1', '2.00', {
        references: ['12'],
        invoiceNumbers: [],
        vendorName: 'Acme Services',
      }),
      TOLERANCE,
    );
    expect(candidate.referenceHit).toBe(false);
    expect(candidate.reasons.find((r) => r.signal === 'vendor')?.matched).toBe(
      false,
    );
    expect(classify(candidate)).toBe('UNMATCHED');
  });
});
