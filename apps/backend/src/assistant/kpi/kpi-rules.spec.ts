import { applySearchRules } from '../search/search-reading';
import { readBankQuestion } from '../bank/bank-reading';
import { readWithRules } from '../chat/interpreter/rule-interpreter';
import {
  SUPPORTED_QUESTIONS,
  parseIntent,
  type IntentName,
} from '../chat/intents';
import { inheritFrom, preferPaymentList } from './kpi-rules';
import type { KpiQuery } from './kpi.types';

const read = (message: string, previous?: KpiQuery) => {
  const reading = readWithRules(message, previous);
  return reading.kind === 'intent'
    ? [reading.intent.name, reading.intent.params]
    : reading.kind;
};

describe('KPI questions read by the rules', () => {
  it.each([
    ['What is the match rate?', 'kpi_match_rate', {}],
    ['how many transactions are matched', 'kpi_match_rate', {}],
    ['Which invoices are overdue?', 'kpi_overdue', {}],
    ['what is overdue', 'kpi_overdue', {}],
    ['How much is outstanding?', 'kpi_outstanding', {}],
    [
      'how much do we owe Acme Traders?',
      'kpi_outstanding',
      { vendor: 'Acme Traders' },
    ],
    [
      'overdue invoices for Acme last month',
      'kpi_overdue',
      { vendor: 'Acme', period: 'last_month' },
    ],
    // Another way of naming the vendor must narrow the figure, never be dropped.
    [
      'What is the total spend with Globex?',
      'kpi_invoice_totals',
      { vendor: 'Globex' },
    ],
    [
      'How many invoices does Globex have?',
      'kpi_invoice_totals',
      { vendor: 'Globex' },
    ],
    ['How many invoices do we have?', 'kpi_invoice_totals', {}],
    ['How much did we pay in 2025-02?', 'kpi_paid', { period: '2025-02' }],
    [
      'Compare expenses in 2025 with 2024',
      'kpi_compare',
      { period: '2025', compareTo: '2024', measure: 'expenses' },
    ],
    ['Who are the top vendors?', 'kpi_top_vendors', {}],
    ['top vendors for this year', 'kpi_top_vendors', { period: 'this_year' }],
    [
      'How many invoices do we have this month?',
      'kpi_invoice_totals',
      { period: 'this_month' },
    ],
    [
      'total invoiced from vendor Acme',
      'kpi_invoice_totals',
      { vendor: 'Acme' },
    ],
    ['Show all payments', 'kpi_paid', {}],
    [
      'give list of payments of Cedar Logistics Co',
      'kpi_paid',
      { vendor: 'Cedar Logistics Co' },
    ],
    [
      'list of payments by Acme Traders this month',
      'kpi_paid',
      { vendor: 'Acme Traders', period: 'this_month' },
    ],
    [
      'Which payments were made this month?',
      'kpi_paid',
      { period: 'this_month' },
    ],
    [
      'How many payments were made this month?',
      'kpi_paid',
      { period: 'this_month' },
    ],
    [
      'Show payment details for Indigo Print Works',
      'kpi_paid',
      { vendor: 'Indigo Print Works' },
    ],
    ['Which invoices have been paid?', 'kpi_paid', {}],
    [
      'how much is outstanding on these invoices',
      'kpi_outstanding',
      { scope: 'current_upload' },
    ],
  ])('%s', (message, name, params) => {
    expect(read(message)).toEqual([name, params]);
  });

  it('still explains a definition when asked for one', () => {
    expect(read('How is the match rate calculated?')).toEqual([
      'explain_term',
      { term: 'match_rate' },
    ]);
    expect(read('what does overdue mean')).toEqual([
      'explain_term',
      { term: 'overdue' },
    ]);
  });

  it('asks which period instead of ignoring one it cannot report on', () => {
    const reading = readWithRules('what is overdue last week');
    expect(reading.kind).toBe('clarify');
    if (reading.kind !== 'clarify') return;
    // Every offered choice is itself understood.
    for (const choice of reading.choices) {
      expect(read(choice)).toMatchObject(['kpi_overdue', {}]);
    }
  });

  it.each([
    ['and last month?', { period: 'last_month' }],
    ['what about Globex?', { vendor: 'Globex' }],
    ['only these invoices', { scope: 'current_upload' }],
  ])('follows up with "%s"', (message, params) => {
    const previous: KpiQuery = { intent: 'kpi_overdue' };
    expect(read(message, previous)).toEqual(['kpi_overdue', params]);
  });

  it('keeps what a follow-up does not change', () => {
    const previous: KpiQuery = {
      intent: 'kpi_outstanding',
      vendor: 'Acme',
      period: 'this_year',
    };
    const reading = readWithRules('and last month?', previous);
    expect(inheritFrom('and last month?', reading, previous)).toEqual({
      kind: 'intent',
      intent: {
        name: 'kpi_outstanding',
        params: { vendor: 'Acme', period: 'last_month' },
      },
    });
    // A full new question starts again.
    const fresh = readWithRules('How much is outstanding?', previous);
    expect(inheritFrom('How much is outstanding?', fresh, previous)).toBe(
      fresh,
    );
  });

  it('does not treat a follow-up as a figure when nothing was asked before', () => {
    expect(read('and last month?')).toBe('unsupported');
  });

  it('understands every supported question it offers', () => {
    for (const question of SUPPORTED_QUESTIONS) {
      const read = readWithRules(question);
      expect(
        (
          readBankQuestion(question, read, undefined) ??
          applySearchRules(question, read, undefined)
        ).kind,
      ).toBe('intent');
    }
  });

  it('refuses a parameter the figure does not take', () => {
    expect(parseIntent('kpi_match_rate', { vendor: 'Acme' })).toBeNull();
    expect(parseIntent('kpi_overdue', { period: 'last_week' })).toBeNull();
  });
});

describe('a payment list is not turned into another figure by a model', () => {
  const model = (name: IntentName, params: Record<string, string> = {}) => ({
    kind: 'intent' as const,
    intent: { name, params },
  });
  const message = 'give list of payments of Cedar Logistics Co';

  it('takes the paid figure over the monthly trend, keeping the vendor', () => {
    expect(
      preferPaymentList(
        message,
        model('kpi_monthly_payments', { vendor: 'Cedar Logistics Co' }),
        undefined,
      ),
    ).toEqual(model('kpi_paid', { vendor: 'Cedar Logistics Co' }));
  });

  it('keeps a vendor only the model understood', () => {
    expect(
      preferPaymentList(
        'show all payments',
        model('kpi_monthly_payments', { vendor: 'Acme', currency: 'USD' }),
        undefined,
      ),
    ).toEqual(model('kpi_paid', { vendor: 'Acme', currency: 'USD' }));
  });

  it('leaves a genuine trend question alone', () => {
    const trend = model('kpi_monthly_payments');
    expect(
      preferPaymentList('Show monthly payment trends', trend, undefined),
    ).toBe(trend);
  });

  it('leaves other questions and other figures alone', () => {
    const overdue = model('kpi_overdue');
    expect(
      preferPaymentList('Which invoices are overdue?', overdue, undefined),
    ).toBe(overdue);
    const unrelated = model('show_help');
    expect(preferPaymentList('What can you do?', unrelated, undefined)).toBe(
      unrelated,
    );
  });
});
