/** Phase 14D: reading the new figure questions, and the month and comparison arithmetic. */
import { Money } from '../../common/money/money';
import { readBankQuestion } from '../bank/bank-reading';
import { parseIntent } from '../chat/intents';
import { readWithRules } from '../chat/interpreter/rule-interpreter';
import { applySearchRules } from '../search/search-reading';
import { inheritFrom, readKpi } from './kpi-rules';
import { comparePeriods, monthRows, recentMonths } from './kpi-series';
import type { KpiQuery } from './kpi.types';

const TODAY = new Date('2026-12-23T10:00:00Z');

/** The reading after every rule that runs behind the interpreter. */
const read = (message: string, previous?: KpiQuery) => {
  const first = inheritFrom(
    message,
    readWithRules(message, previous),
    previous,
  );
  const reading =
    readBankQuestion(message, first, undefined) ??
    applySearchRules(message, first, undefined);
  return reading.kind === 'intent'
    ? [reading.intent.name, reading.intent.params]
    : reading.kind;
};

describe('figure questions of phase 14D', () => {
  it.each([
    ['What is the total paid amount?', 'kpi_paid', {}],
    ['How much have we paid this year?', 'kpi_paid', { period: 'this_year' }],
    [
      'What is the total amount pending reconciliation?',
      'kpi_pending_reconciliation',
      {},
    ],
    ['What percentage of invoices have been reconciled?', 'kpi_match_rate', {}],
    ['Show total expenses by vendor', 'kpi_expenses_by_vendor', {}],
    ['What is our monthly invoice volume?', 'kpi_monthly_invoices', {}],
    ['Show monthly payment trends', 'kpi_monthly_payments', {}],
    [
      'Show monthly payment trends in USD',
      'kpi_monthly_payments',
      { currency: 'USD' },
    ],
    ['How many invoices are overdue?', 'kpi_overdue', {}],
    ['How much is still to be paid?', 'kpi_outstanding', {}],
  ])('%s', (message, name, params) => {
    expect(read(message)).toEqual([name, params]);
  });

  it.each([
    [
      "Compare this month's expenses with last month",
      { period: 'this_month', compareTo: 'last_month', measure: 'expenses' },
    ],
    [
      'Compare November and December expenses.',
      { period: '2026-12', compareTo: '2026-11', measure: 'expenses' },
    ],
    [
      'compare payments this year vs last year',
      { period: 'this_year', compareTo: 'last_year', measure: 'paid' },
    ],
    [
      'compare expenses with last month',
      { period: 'this_month', compareTo: 'last_month', measure: 'expenses' },
    ],
    [
      'Compare expenses in USD for Acme this month with last month',
      {
        period: 'this_month',
        compareTo: 'last_month',
        measure: 'expenses',
        vendor: 'Acme',
        currency: 'USD',
      },
    ],
  ])('%s', (message, params) => {
    const reading = readKpi(message, undefined, TODAY);
    expect(reading).toEqual({
      kind: 'intent',
      intent: { name: 'kpi_compare', params },
    });
    expect(parseIntent('kpi_compare', params)).not.toBeNull();
  });

  it.each([
    'compare expenses',
    'compare outstanding this month with last month',
    'compare expenses of last week with this week',
  ])('asks before comparing: %s', (message) => {
    expect(readKpi(message, undefined, TODAY)?.kind).toBe('clarify');
  });

  it('offers only comparison choices that it can read itself', () => {
    const asked = readKpi('compare expenses', undefined, TODAY);
    if (asked?.kind !== 'clarify') throw new Error('expected a question');
    for (const choice of asked.choices) {
      expect(readKpi(choice, undefined, TODAY)?.kind).toBe('intent');
    }
  });

  it('adds a currency to the previous figure in a follow-up', () => {
    expect(
      read('and in USD?', { intent: 'kpi_paid', period: 'this_year' }),
    ).toEqual(['kpi_paid', { period: 'this_year', currency: 'USD' }]);
  });

  it('does not drop a vendor the figure cannot apply', () => {
    expect(read('unmatched amount for Acme')).toBe('clarify');
  });

  it('leaves bank row questions to the bank search', () => {
    expect(read('What is the total outgoing payment amount?')).toEqual([
      'find_transactions',
      { direction: 'outgoing' },
    ]);
  });
});

const money = (value: string) => Money.parse(value);

describe('month rows', () => {
  const entry = (date: string, amount: string, currency = 'USD') => ({
    date: new Date(`${date}T00:00:00Z`),
    currency,
    kind: '',
    count: 1,
    amount: money(amount),
  });

  it('covers the last twelve months up to today', () => {
    expect(recentMonths(TODAY)).toMatchObject({
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });

  it('shows a month without records as zero, from the first record on', () => {
    const rows = monthRows(
      [
        entry('2026-09-03', '10.10'),
        entry('2026-09-20', '0.20'),
        entry('2026-11-05', '5'),
      ],
      recentMonths(TODAY),
      TODAY,
      'payment',
    );
    expect(rows.map((r) => [r.label, r.amount, r.count])).toEqual([
      ['2026-09', '10.30', 2],
      ['2026-10', '0.00', 0],
      ['2026-11', '5.00', 1],
      ['2026-12', '0.00', 0],
    ]);
  });

  it('is empty when there is nothing', () => {
    expect(monthRows([], recentMonths(TODAY), TODAY, 'invoice')).toEqual([]);
  });
});

describe('period comparison', () => {
  const part = (currency: string, amount: string) => ({
    currency,
    kind: '',
    count: 1,
    amount: money(amount),
  });

  it('keeps currencies apart and gives no percentage from zero', () => {
    const { figures, changes } = comparePeriods(
      { label: 'Now', parts: [part('USD', '150'), part('INR', '90')] },
      { label: 'Before', parts: [part('USD', '200')] },
      'invoice',
    );
    expect(figures.map((f) => [f.label, f.currency, f.amount])).toEqual([
      ['Before', 'INR', '0.00'],
      ['Now', 'INR', '90.00'],
      ['Before', 'USD', '200.00'],
      ['Now', 'USD', '150.00'],
    ]);
    expect(changes).toEqual([
      { currency: 'INR', difference: '90.00', percent: null },
      { currency: 'USD', difference: '-50.00', percent: '-25.0' },
    ]);
  });
});
