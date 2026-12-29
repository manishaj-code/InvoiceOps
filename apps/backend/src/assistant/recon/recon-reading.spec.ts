import { readReconciliation } from './recon-reading';
import { readWithRules } from '../chat/interpreter/rule-interpreter';

const read = (message: string) =>
  readReconciliation(message, readWithRules(message));

const intent = (name: string, invoice?: string) => ({
  kind: 'intent',
  intent: { name, params: invoice ? { invoice } : {} },
});

describe('readReconciliation', () => {
  it.each([
    ['Reconcile this transaction with INV-0432', 'INV-0432'],
    ['Match this payment with INV-7', 'INV-7'],
    ['Split this payment between INV-1 and INV-2', 'INV-1'],
    ['Find the matching invoice for this payment', undefined],
    ['Which invoice is this payment for? match it', undefined],
  ])('reads "%s" as a reconciliation request', (message, invoice) => {
    expect(read(message)).toEqual(intent('reconcile_transaction', invoice));
  });

  it.each([
    'Unmatch this transaction',
    'Reverse the match for INV-9',
    'Undo that reconciliation',
  ])('reads "%s" as an unmatch request', (message) => {
    expect(read(message)).toMatchObject({
      kind: 'intent',
      intent: { name: 'unmatch_transaction' },
    });
  });

  it.each([
    'Show my bank statement',
    'Show the reconciliation history',
    'Which transactions are unmatched?',
    'Which transactions are reconciled?',
    'How is the match rate calculated?',
    'Explain the difference between paid and reconciled',
    'Which bank transactions match INV-1?',
    'Which bank transactions match it?',
    'Show the matching bank transaction',
    'Approve it',
  ])('leaves "%s" to the other rules', (message) => {
    expect(read(message)).toBeNull();
  });

  it('asks instead of dropping an amount the person typed', () => {
    expect(read('Match 200.00 of this payment with INV-1')).toMatchObject({
      kind: 'clarify',
    });
    expect(
      read('Split this payment: USD 300 to INV-1 and INV-2'),
    ).toMatchObject({ kind: 'clarify' });
  });
});
