// The two periods of "compare November and December" or "this month with last month".
import { readPeriod, resolvePeriod } from './period';

export type Comparison =
  | { kind: 'periods'; period: string; compareTo: string; matched: string[] }
  | { kind: 'unsupported'; matched: string }
  | { kind: 'unclear' };

const SEPARATOR = /\b(?:with|and|vs\.?|versus|to|against|than)\b/i;

/** With one period named, what it is compared with. */
const PAIRS: Record<string, [string, string]> = {
  last_month: ['this_month', 'last_month'],
  this_month: ['this_month', 'last_month'],
  last_quarter: ['this_quarter', 'last_quarter'],
  this_quarter: ['this_quarter', 'last_quarter'],
  last_year: ['this_year', 'last_year'],
  this_year: ['this_year', 'last_year'],
};

export function readComparison(message: string, today: Date): Comparison {
  const found: { period: string; matched: string }[] = [];
  for (const part of message.split(SEPARATOR)) {
    // "2025 with 2024": a year on its own is a period once a comparison separates the parts.
    const bareYear =
      /^\W*(20\d{2})\W*$/.exec(part) ??
      /\b(?:in|for|during)?\s*(20\d{2})\W*$/i.exec(part);
    const reading = readPeriod(bareYear ? `in ${bareYear[1]}` : part, today);
    if (reading.kind === 'unsupported') {
      return { kind: 'unsupported', matched: reading.matched };
    }
    if (reading.kind === 'period') found.push(reading);
  }
  const matched = found.map((entry) => entry.matched);
  const periods = [...new Set(found.map((entry) => entry.period))];

  if (periods.length === 1) {
    const pair = PAIRS[periods[0]];
    return pair
      ? { kind: 'periods', period: pair[0], compareTo: pair[1], matched }
      : { kind: 'unclear' };
  }
  if (periods.length !== 2 || periods.includes('all_time')) {
    return { kind: 'unclear' };
  }
  // The later period is the one reported; the earlier one is what it is measured against.
  const starts = (period: string) => resolvePeriod(period, today).from!;
  const [earlier, later] = [...periods].sort((a, b) =>
    starts(a).localeCompare(starts(b)),
  );
  return { kind: 'periods', period: later, compareTo: earlier, matched };
}
