import { readDetail } from './kpi-detail';

describe('how much of a figure is shown', () => {
  it.each([
    ['What is the total paid amount?', 'summary'],
    ['How much have we paid?', 'summary'],
    ['How much is outstanding?', 'summary'],
    ['How many invoices do we have?', 'summary'],
    ['How many invoices are overdue?', 'summary'],
    ['How many payments were made this month?', 'summary'],
    ['What is the total unmatched amount?', 'summary'],
    ['Show the total paid amount', 'summary'],
    ['What is the match rate?', 'summary'],
    ['Show all payments', 'records'],
    ['Show overdue invoices', 'records'],
    ['Which invoices are overdue?', 'records'],
    ['Which invoices are unpaid?', 'records'],
    ['Which payments were made this month?', 'records'],
    ['Show payment details for Indigo Print Works', 'records'],
    ['List invoices pending approval', 'records'],
  ] as const)('%s -> %s', (message, expected) => {
    expect(readDetail(message)).toBe(expected);
  });

  it('keeps the kind of answer for a follow-up that only changes the period', () => {
    expect(readDetail('and last month?', 'records')).toBe('records');
    expect(readDetail('and last month?', 'summary')).toBe('summary');
    expect(readDetail('and last month?')).toBe('summary');
  });

  it('does not carry it over to a new question', () => {
    expect(readDetail('How much is outstanding?', 'records')).toBe('summary');
  });
});
