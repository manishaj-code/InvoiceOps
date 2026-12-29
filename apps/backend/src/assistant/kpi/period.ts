// Reporting periods: finding one in a question and turning it into dates. Dates are UTC,
// like the reports and the dashboard. A time expression that is not supported is reported as
// such, so it is never silently replaced by "all time".
const KEYWORDS = [
  'all_time',
  'this_month',
  'last_month',
  'this_quarter',
  'last_quarter',
  'this_year',
  'last_year',
  'last_30_days',
  'last_90_days',
] as const;
type Keyword = (typeof KEYWORDS)[number];

export const PERIOD_HELP = `${KEYWORDS.join(', ')}, YYYY-MM or YYYY`;

const MONTH_PERIOD = /^(\d{4})-(0[1-9]|1[0-2])$/;
const YEAR_PERIOD = /^20\d{2}$/;

export const isPeriod = (value: string): boolean =>
  (KEYWORDS as readonly string[]).includes(value) ||
  MONTH_PERIOD.test(value) ||
  YEAR_PERIOD.test(value);

export interface DateWindow {
  from: string | null;
  to: string | null;
  label: string;
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const day = (date: Date) => date.toISOString().slice(0, 10);
const utc = (year: number, month: number, date: number) =>
  new Date(Date.UTC(year, month, date));

/** `months` whole months starting at month index `start` of `year` (may be negative). */
function span(year: number, start: number, months: number, name: string) {
  const from = day(utc(year, start, 1));
  const to = day(utc(year, start + months, 0));
  return { from, to, label: `${name} (${from} to ${to})` };
}

export function resolvePeriod(period: string, today: Date): DateWindow {
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  const quarter = month - (month % 3);
  const rolling = (days: number) => {
    const from = day(utc(year, month, today.getUTCDate() - (days - 1)));
    const to = day(today);
    return { from, to, label: `Last ${days} days (${from} to ${to})` };
  };

  const monthly = MONTH_PERIOD.exec(period);
  if (monthly) {
    const index = Number(monthly[2]) - 1;
    const name = `${MONTHS[index][0].toUpperCase()}${MONTHS[index].slice(1)}`;
    return span(Number(monthly[1]), index, 1, `${name} ${monthly[1]}`);
  }
  if (YEAR_PERIOD.test(period)) return span(Number(period), 0, 12, period);

  switch (period as Keyword) {
    case 'this_month':
      return span(year, month, 1, 'This month');
    case 'last_month':
      return span(year, month - 1, 1, 'Last month');
    case 'this_quarter':
      return span(year, quarter, 3, 'This quarter');
    case 'last_quarter':
      return span(year, quarter - 3, 3, 'Last quarter');
    case 'this_year':
      return span(year, 0, 12, 'This year');
    case 'last_year':
      return span(year - 1, 0, 12, 'Last year');
    case 'last_30_days':
      return rolling(30);
    case 'last_90_days':
      return rolling(90);
    default:
      return { from: null, to: null, label: 'All time' };
  }
}

export type PeriodReading =
  | { kind: 'period'; period: string; matched: string }
  | { kind: 'unsupported'; matched: string }
  | { kind: 'none' };

const UNSUPPORTED =
  /\b(today|yesterday|tomorrow|(this|last|next|previous|past) (week|fortnight)|next (month|quarter|year)|(financial|fiscal) year|q[1-4]|(last|past|next) \d+ (days?|weeks?|months?|years?)|since \w+|between \w+ and \w+)\b/i;

const PHRASES: [RegExp, Keyword][] = [
  [/\b(all time|overall|so far|ever)\b/i, 'all_time'],
  [/\b(this|current) month\b/i, 'this_month'],
  [/\b(last|previous) month\b/i, 'last_month'],
  [/\b(this|current) quarter\b/i, 'this_quarter'],
  [/\b(last|previous) quarter\b/i, 'last_quarter'],
  [/\b(this|current) year\b/i, 'this_year'],
  [/\b(last|previous) year\b/i, 'last_year'],
  [/\b(last|past) 30 days\b/i, 'last_30_days'],
  [/\b(last|past) 90 days\b/i, 'last_90_days'],
];

// "may" is also a verb, so it counts as a month only after a preposition or before a year.
const MONTH_NAME = new RegExp(
  `\\b(?:(?:in|for|during|about) (${MONTHS.join('|')})(?: (20\\d{2}))?|(${MONTHS.filter((name) => name !== 'may').join('|')})(?: (20\\d{2}))?|(may) (20\\d{2}))\\b`,
  'i',
);
const ISO_MONTH = /\b(20\d{2})-(0[1-9]|1[0-2])\b(?!-)/;
const BARE_YEAR = /\b(?:in|for|during) (20\d{2})\b/i;

export function readPeriod(message: string, today: Date): PeriodReading {
  const found = (match: RegExpExecArray, period: string): PeriodReading => ({
    kind: 'period',
    period,
    matched: match[0],
  });

  // Supported phrases first: "last 30 days" must not be refused as "last N days".
  for (const [pattern, keyword] of PHRASES) {
    const match = pattern.exec(message);
    if (match) return found(match, keyword);
  }
  const unsupported = UNSUPPORTED.exec(message);
  if (unsupported) return { kind: 'unsupported', matched: unsupported[0] };

  const iso = ISO_MONTH.exec(message);
  if (iso) return found(iso, `${iso[1]}-${iso[2]}`);

  const named = MONTH_NAME.exec(message);
  if (named) {
    const name = (named[1] ?? named[3] ?? named[5]).toLowerCase();
    const index = MONTHS.indexOf(name);
    const stated = named[2] ?? named[4] ?? named[6];
    // Without a year, the most recent such month that has started.
    const year = stated
      ? Number(stated)
      : today.getUTCFullYear() - (index > today.getUTCMonth() ? 1 : 0);
    return found(named, `${year}-${String(index + 1).padStart(2, '0')}`);
  }

  const bare = BARE_YEAR.exec(message);
  return bare ? found(bare, bare[1]) : { kind: 'none' };
}
