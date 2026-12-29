import { readWithRules } from '../chat/interpreter/rule-interpreter';
import type { Reading } from '../chat/interpreter/types';
import { readBankQuestion } from './bank-reading';

const TODAY = new Date('2026-12-23T00:00:00Z');

const read = (message: string, previous?: Record<string, string>) =>
  readBankQuestion(message, readWithRules(message), previous, TODAY);

const intent = (name: string, params: Record<string, string> = {}) => ({
  kind: 'intent',
  intent: { name, params },
});

describe('bank row questions', () => {
  it.each<[string, Record<string, string>]>([
    [
      'Which payments are unmatched?',
      { state: 'unmatched', direction: 'outgoing' },
    ],
    [
      'Show unmatched bank transactions',
      { state: 'unmatched', direction: 'outgoing' },
    ],
    ['What is the total outgoing payment amount?', { direction: 'outgoing' }],
    [
      'How much money came in? Show all incoming transactions',
      { direction: 'incoming' },
    ],
    ['Show all bank transactions', {}],
    [
      'Show transactions over $500 last month',
      { currency: 'USD', over: '500.00', period: 'last_month' },
    ],
    ['Show transactions to Acme Traders', { text: 'Acme Traders' }],
    [
      'Which bank transactions are partly matched?',
      { state: 'partially_matched', direction: 'outgoing' },
    ],
    [
      'List transactions not matched yet',
      { state: 'unmatched', direction: 'outgoing' },
    ],
    [
      'Show all transactions in the uploaded statement',
      { scope: 'current_upload' },
    ],
    ['Show transactions with reference PAYREF001', { reference: 'PAYREF001' }],
  ])('searches the rows for "%s"', (message, params) => {
    expect(read(message)).toEqual(intent('find_transactions', params));
  });

  it.each<[string, string]>([
    ['Which bank transactions match INV-0432?', 'reconciliation'],
  ])('asks about one invoice for "%s"', (message, aspect) => {
    expect(read(message)).toEqual(
      intent('invoice_detail', { invoice: 'INV-0432', aspect }),
    );
  });

  it('reads "that payment" as the row just shown', () => {
    expect(read('Show that payment')).toEqual(intent('transaction_detail'));
    expect(read('Find the matching invoice for this payment')).toEqual(
      intent('transaction_detail'),
    );
  });

  it('reads the same reference and the history', () => {
    expect(read('Find transactions with the same payment reference')).toEqual(
      intent('same_reference'),
    );
    expect(read('Show the reconciliation history')).toEqual(
      intent('reconciliation_history'),
    );
  });

  it('pages and narrows the previous search', () => {
    const previous = { state: 'unmatched', direction: 'outgoing' };
    expect(read('Show the next page', previous)).toEqual(
      intent('find_transactions', { ...previous, page: '2' }),
    );
    expect(read('and last month?', previous)).toEqual(
      intent('find_transactions', { ...previous, period: 'last_month' }),
    );
  });

  it.each([
    'Show transactions from last week',
    'Show all transactions except unmatched ones',
    'Show transactions in USD and INR',
  ])('asks instead of dropping a filter: "%s"', (message) => {
    expect((read(message) as Reading).kind).toBe('clarify');
  });

  // A count of unmatched rows is answered by the rows themselves (count and total), not by the
  // match rate, which only says how many are matched.
  it('answers "How many bank transactions are unmatched?" with the unmatched rows', () => {
    expect(read('How many bank transactions are unmatched?')).toEqual({
      kind: 'intent',
      intent: {
        name: 'find_transactions',
        params: { direction: 'outgoing', state: 'unmatched' },
      },
    });
  });

  // These keep the cards they had before.
  it.each([
    'Show my bank statement',
    'Show my bank transactions',
    'What is the match rate?',
    'Confirm the matches of these transactions',
    'Record a payment from this bank row',
    'Show all invoices',
    'Which invoices are partially paid?',
    'Show the payment reference for this invoice',
    'Explain the difference between paid and reconciled',
  ])('leaves "%s" to the other rules', (message) => {
    expect(read(message)).toBeNull();
  });
});
