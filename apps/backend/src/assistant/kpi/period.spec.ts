import { isPeriod, readPeriod, resolvePeriod } from './period';

const TODAY = new Date('2026-02-15T10:00:00Z');
const window = (period: string) => {
  const { from, to } = resolvePeriod(period, TODAY);
  return [from, to];
};

describe('resolvePeriod', () => {
  it.each([
    ['all_time', null, null],
    ['this_month', '2026-02-01', '2026-02-28'],
    ['last_month', '2026-01-01', '2026-01-31'],
    ['this_quarter', '2026-01-01', '2026-03-31'],
    ['last_quarter', '2025-10-01', '2025-12-31'],
    ['this_year', '2026-01-01', '2026-12-31'],
    ['last_year', '2025-01-01', '2025-12-31'],
    ['last_30_days', '2026-01-17', '2026-02-15'],
    ['2024-02', '2024-02-01', '2024-02-29'],
    ['2025', '2025-01-01', '2025-12-31'],
  ])('%s', (period, from, to) => {
    expect(window(period)).toEqual([from, to]);
  });

  it('accepts only the supported values', () => {
    expect(isPeriod('2026-13')).toBe(false);
    expect(isPeriod('last_week')).toBe(false);
  });
});

describe('readPeriod', () => {
  const period = (message: string) => {
    const reading = readPeriod(message, TODAY);
    return reading.kind === 'period' ? reading.period : reading.kind;
  };

  it.each([
    ['overdue this month', 'this_month'],
    ['match rate for the previous quarter', 'last_quarter'],
    ['totals for the past 30 days', 'last_30_days'],
    ['outstanding in January', '2026-01'],
    // A month that has not started yet means last year's.
    ['outstanding in March', '2025-03'],
    ['totals for May 2025', '2025-05'],
    ['totals for 2025-11', '2025-11'],
    ['how many invoices in 2025', '2025'],
    ['overdue last week', 'unsupported'],
    ['overdue since January', 'unsupported'],
    ['totals for the last 7 days', 'unsupported'],
    ['may I see what is overdue', 'none'],
    ['open invoice INV-2025', 'none'],
  ])('%s -> %s', (message, expected) => {
    expect(period(message)).toBe(expected);
  });
});
