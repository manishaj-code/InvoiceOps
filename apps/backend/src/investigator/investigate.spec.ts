import { Money } from '../common/money/money';
import type { MatchPayment } from '../reconciliation/matching/score';
import { investigate, isQuoted } from './investigate';
import type { InvestigationInput, OpenInvoice } from './investigator.types';
import { deductionRules, DeductionRule } from './rules';

const m = (value: string) => Money.parse(value);
const TDS: DeductionRule = {
  name: 'TDS 2%',
  type: 'PERCENT',
  percent: '2',
  appliesTo: 'BEFORE_TAX',
};
const CHARGE: DeductionRule = {
  name: 'Bank charge',
  type: 'UP_TO',
  maxAmount: '50.00',
  currency: 'INR',
};

const invoice = (
  number: string,
  total: string,
  extra: Partial<OpenInvoice> = {},
): OpenInvoice => ({
  id: number,
  number,
  vendorId: 'acme',
  vendorName: 'Acme Supplies',
  currency: 'INR',
  total: m(total),
  beforeTax: null,
  outstanding: m(total),
  invoiceDate: '2026-11-01',
  ...extra,
});

const payment = (
  id: string,
  amount: string,
  extra: Partial<MatchPayment> = {},
): MatchPayment => ({
  id,
  paymentNumber: id,
  date: '2026-11-14',
  remaining: m(amount),
  currency: 'INR',
  references: [],
  invoiceNumbers: [],
  vendorName: 'Acme Supplies',
  ...extra,
});

const run = (
  amount: string,
  description: string,
  extra: Partial<InvestigationInput> = {},
) =>
  investigate({
    txn: {
      id: 't1',
      date: '2026-11-14',
      amount: m(amount),
      currency: 'INR',
      description,
      reference: '',
    },
    invoices: [],
    payments: [],
    rejectedPaymentIds: new Set(),
    earlier: [],
    rules: [],
    limits: { maxInvoices: 5, maxVendorInvoices: 20, timeLimitMs: 2000 },
    toleranceDays: 5,
    ...extra,
  });

const acme = [
  invoice('INV-1042', '147500.00', { beforeTax: m('125000.00') }),
  invoice('INV-1051', '94400.00', { beforeTax: m('80000.00') }),
];

describe('investigate', () => {
  it('explains the worked example with TDS on the before-tax value', () => {
    const result = run('237800.00', 'NEFT ACME SUPPLIES INV 1042 1051', {
      invoices: acme,
      rules: [TDS],
    });
    expect(result.status).toBe('EXPLAINED');
    expect(result.proposals[0]).toMatchObject({
      kind: 'PAY_INVOICES',
      deductionRule: 'TDS 2%',
      deductionTotal: '4100.00',
      summary: 'Pays INV-1042 and INV-1051, less 4100.00 INR (TDS 2%).',
    });
    expect(result.proposals[0].lines.map((l) => [l.pay, l.deduction])).toEqual([
      ['145000.00', '2500.00'],
      ['92800.00', '1600.00'],
    ]);
  });

  it('assumes no deduction when none is configured', () => {
    const result = run('237800.00', 'NEFT ACME INV 1042 1051', {
      invoices: acme,
    });
    expect(result.status).toBe('NOT_EXPLAINED');
    expect(result.trace.find((s) => s.code === 'COMBINED')?.detail).toContain(
      '4100.00 INR more than paid',
    );
    expect(result.trace.at(-1)?.code).toBe('PART_PAYMENT');
  });

  it('stops at a recorded payment of the amount', () => {
    const result = run('500.00', 'NEFT ACME', {
      invoices: [invoice('INV-1', '500.00')],
      payments: [payment('PAY-1', '500.00')],
    });
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0]).toMatchObject({
      kind: 'MATCH_PAYMENT',
      paymentId: 'PAY-1',
    });
    expect(result.trace).toHaveLength(1);
  });

  it('says why a rejected payment of the amount is not proposed', () => {
    const result = run('500.00', 'NEFT', {
      payments: [payment('PAY-1', '500.00')],
      rejectedPaymentIds: new Set(['PAY-1']),
    });
    expect(result.proposals).toHaveLength(0);
    expect(result.trace[0].detail).toContain('rejected for this row');
  });

  it('shows both of two equal answers and picks neither', () => {
    const result = run('500.00', 'NEFT ACME', {
      invoices: [invoice('A-1', '500.00'), invoice('A-2', '500.00')],
    });
    expect(result.status).toBe('AMBIGUOUS');
    expect(result.proposals.map((p) => p.lines[0].invoiceId).sort()).toEqual([
      'A-1',
      'A-2',
    ]);
  });

  it('combines invoices of one vendor only', () => {
    const invoices = [
      invoice('A-1', '300.00'),
      invoice('B-1', '200.00', { vendorId: 'b', vendorName: 'Borealis' }),
    ];
    expect(run('500.00', 'NEFT ACME BOREALIS', { invoices }).status).toBe(
      'NOT_EXPLAINED',
    );
  });

  it('ignores another currency', () => {
    const result = run('500.00', 'NEFT ACME', {
      invoices: [invoice('A-1', '500.00', { currency: 'USD' })],
      payments: [payment('PAY-1', '500.00', { currency: 'USD' })],
    });
    expect(result.status).toBe('NOT_EXPLAINED');
  });

  it('never combines more than five invoices', () => {
    const invoices = [1, 2, 3, 4, 5, 6].map((n) => invoice(`A-${n}`, '10.00'));
    expect(run('60.00', 'NEFT ACME', { invoices }).status).toBe(
      'NOT_EXPLAINED',
    );
    expect(run('50.00', 'NEFT ACME', { invoices }).status).toBe('AMBIGUOUS');
  });

  it('says when only the most recent invoices were searched', () => {
    const result = run('10.00', 'NEFT ACME', {
      invoices: [
        invoice('A-new', '7.00', { invoiceDate: '2026-11-10' }),
        invoice('A-old', '10.00', { invoiceDate: '2025-01-01' }),
      ],
      limits: { maxInvoices: 5, maxVendorInvoices: 1, timeLimitMs: 2000 },
    });
    expect(result.status).toBe('NOT_EXPLAINED');
    expect(result.trace.some((s) => s.outcome === 'LIMIT')).toBe(true);
  });

  it('says when the time limit stops the search', () => {
    let clock = 0;
    const invoices = Array.from({ length: 20 }, (_, n) =>
      invoice(`A-${n}`, '1.00'),
    );
    const result = run('999.00', 'NEFT ACME', {
      invoices,
      now: () => (clock += 5000),
    });
    expect(result.trace.map((s) => s.label)).toContain('Time limit');
  });

  it('proposes a part payment of the one quoted invoice', () => {
    const result = run('400.00', 'ACME INV-1042', {
      invoices: [invoice('INV-1042', '1000.00')],
    });
    expect(result.proposals[0]).toMatchObject({ kind: 'PART_PAYMENT' });
    expect(result.proposals[0].lines[0]).toMatchObject({
      pay: '400.00',
      remaining: '600.00',
    });
  });

  it('accepts a configured bank charge up to its limit', () => {
    const invoices = [invoice('INV-1042', '1000.00')];
    const within = run('960.00', 'ACME INV-1042', {
      invoices,
      rules: [CHARGE],
    });
    expect(within.proposals[0].deductionTotal).toBe('40.00');
    const beyond = run('900.00', 'ACME INV-1042', {
      invoices,
      rules: [CHARGE],
    });
    expect(beyond.proposals[0].kind).toBe('PART_PAYMENT');
  });

  it('takes no percentage from a part-settled invoice', () => {
    const result = run('97500.00', 'ACME', {
      invoices: [
        invoice('A-1', '147500.00', {
          beforeTax: m('125000.00'),
          outstanding: m('100000.00'),
        }),
      ],
      rules: [TDS],
    });
    expect(result.proposals).toHaveLength(0);
  });

  it('warns when the amount was already matched', () => {
    const result = run('500.00', 'NEFT ACME', {
      earlier: [
        {
          paymentNumber: 'PAY-000009',
          vendorId: 'acme',
          vendorName: 'Acme Supplies',
          amount: m('500.00'),
          currency: 'INR',
          bankDate: '2026-11-01',
        },
      ],
    });
    expect(result.warnings[0]).toContain('PAY-000009');
  });

  it('gives the same id for the same facts and a new one when they change', () => {
    const invoices = [invoice('A-1', '500.00')];
    const first = run('500.00', 'ACME', { invoices }).proposals[0].id;
    expect(run('500.00', 'ACME', { invoices }).proposals[0].id).toBe(first);
    const changed = [
      invoice('A-1', '600.00', { outstanding: m('500.00') }),
      invoice('A-2', '500.00'),
    ];
    const ids = run('500.00', 'ACME', { invoices: changed }).proposals.map(
      (p) => p.id,
    );
    expect(ids).toContain(first);
  });
});

describe('isQuoted', () => {
  it('reads the digits only beside the letters', () => {
    expect(isQuoted('INV 1042 1051', 'INV-1051')).toBe(true);
    expect(isQuoted('PAID IN 2026', 'INV-2026')).toBe(false);
    expect(isQuoted('INV-10511', 'INV-1051')).toBe(false);
  });
});

describe('deduction rules', () => {
  it('are empty unless configured', () => {
    expect(deductionRules.parse(undefined)).toEqual([]);
  });

  it('reject a rule without its currency and text that is not JSON', () => {
    const charge = '[{"name":"x","type":"UP_TO","maxAmount":"50"}]';
    expect(deductionRules.safeParse(charge).success).toBe(false);
    expect(deductionRules.safeParse('TDS').success).toBe(false);
  });
});
