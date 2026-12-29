import { readAspect } from '../detail/aspects';
import { readOneInvoice, readSelectedQuestion } from './references';

describe('questions that name no invoice', () => {
  it.each([
    ['What is the GST amount?', 'tax'],
    ['Who is the vendor?', 'vendor'],
    ['What is the invoice due date?', 'due_date'],
    ['What is the payment status?', 'payment'],
  ])('%s asks about one invoice', (message, aspect) => {
    expect(readOneInvoice(message)).toEqual({
      kind: 'intent',
      intent: { name: 'invoice_detail', params: { aspect } },
    });
    expect(readSelectedQuestion(message)).toBe(aspect);
  });

  it.each([
    ['How much is outstanding?', 'outstanding'],
    ['Show the matching bank transaction.', 'reconciliation'],
    ['Show me the invoice document.', 'overview'],
  ])('%s means one invoice only while one is selected', (message, aspect) => {
    expect(readOneInvoice(message)).toBeNull();
    expect(readSelectedQuestion(message)).toBe(aspect);
  });

  it.each([
    'What is the total outstanding amount?',
    'How much is outstanding in INR?',
    'What is the total tax amount this month?',
    'Who are the top vendors?',
    'Show invoices',
  ])('leaves "%s" to the figures and searches', (message) => {
    expect(readSelectedQuestion(message)).toBeNull();
  });

  it('reads "all extracted details" as the whole record, not its state', () => {
    expect(readAspect('Show me all extracted details of INV-1')).toBe(
      'overview',
    );
    expect(readAspect('Is INV-1 successfully extracted?')).toBe('status');
  });
});
