// What a question narrows its answer by: state, payment, vendor, amount, currency and period.
// Read the same way whichever interpreter chose the intent, so a filter the person typed is
// never dropped without saying so.
import { Money } from '../../common/money/money';
import { readPeriod } from '../kpi/period';
import type {
  DateField,
  InvoiceSearchQuery,
  SearchPayment,
  SearchStatus,
} from './search.types';

export interface Qualifiers {
  /** Only the filters the message itself states. */
  filters: InvoiceSearchQuery;
  /** The period phrase was about an unsupported range ("last week"). */
  unsupportedPeriod?: string;
  /** Why the filters cannot be applied as typed. */
  problem?: { question: string; choices: string[] };
  /** "the same vendor": resolved from the conversation. */
  sameVendor: boolean;
  /** An invoice number or file name, as opposed to any number in the message. */
  invoiceCode?: string;
  /** The message with the currency and amount words taken out. */
  withoutMoney: string;
}

export const UPLOAD_SCOPE =
  /\b(this upload|current upload|(these|the uploaded|uploaded) (invoices|files)|in this chat|just uploaded)\b/i;
const SAME_VENDOR = /\b(the )?(same|that|this) (vendor|supplier)\b/i;
const NEGATED =
  /(\b(not|never|without|except|excluding)\b|n['’]t\b)[\w\s]{0,20}\b(approved|rejected|paid|reviewed|processed|uploaded)\b/i;

const STATUS_PATTERNS: [SearchStatus, RegExp][] = [
  [
    'pending_approval',
    /\b((pending|awaiting|waiting for|waiting on) (for )?approval|approval pending|to be approved)\b/i,
  ],
  ['approved', /\bapproved\b/i],
  ['rejected', /\brejected\b/i],
  [
    'needs_review',
    /\b(needs?|needing|in|under|pending|awaiting) (a )?review\b/i,
  ],
  ['failed', /\bfailed\b/i],
  ['processing', /\b(still |being )processing\b|\bin processing\b/i],
];

const PAYMENT_PATTERNS: [SearchPayment, RegExp][] = [
  ['partially_paid', /\b(partially|partly|part)[ -]paid\b/i],
  ['overdue', /\boverdue\b/i],
  ['outstanding', /\b(unpaid|outstanding)\b/i],
  // "paid amount" is a figure about payments, not a filter on invoices.
  [
    'paid',
    /\bfully paid\b|\bpaid (invoices?|bills?)\b|\b(invoices?|bills?)\b.*\b(are|were|been|got|is) paid\b/i,
  ],
];

const CURRENCY_PATTERNS: ['INR' | 'USD' | 'EUR' | 'GBP', RegExp][] = [
  ['INR', /₹|\brs\.?(?=\s*\d)|\binr\b|\brupees?\b/i],
  ['USD', /\$|\busd\b|\bdollars?\b/i],
  ['EUR', /€|\beur\b|\beuros?\b/i],
  ['GBP', /£|\bgbp\b|\bpounds?\b/i],
];

const SYMBOL = String.raw`(?:₹|\$|€|£|rs\.?|inr|usd|eur|gbp)?\s*`;
const NUMBER = String.raw`(\d[\d,]*(?:\.\d{1,2})?)(?:\s*(k|thousand|lakhs?|crores?|million)\b)?`;
// A count of days or months is not an amount.
const NOT_A_SPAN = String.raw`(?!\d|[,.]\d)(?!\s*(?:days?|weeks?|months?|years?)\b)`;
const UNIT = String.raw`(?:\s*(?:inr|usd|eur|gbp|rupees|dollars|euros|pounds)\b)?`;

const MULTIPLIERS: Record<string, string> = {
  k: '1000',
  thousand: '1000',
  lakh: '100000',
  lakhs: '100000',
  crore: '10000000',
  crores: '10000000',
  million: '1000000',
};

const BOUNDS: ['over' | 'under' | 'atLeast' | 'atMost', string][] = [
  ['atLeast', 'at least|minimum of|no less than'],
  ['atMost', 'at most|up to|maximum of|no more than'],
  ['over', 'greater than|more than|higher than|over|above|exceeding'],
  ['under', 'less than|lower than|under|below'],
];

const digits = (value: string, unit: string | undefined): string => {
  const base = Money.parse(value.replace(/,/g, ''));
  const times = unit ? MULTIPLIERS[unit.toLowerCase()] : undefined;
  return (times ? base.mul(times) : base).toString();
};

function readAmounts(message: string) {
  const filters: InvoiceSearchQuery = {};
  let rest = message;
  const between = new RegExp(
    `\\bbetween\\s+${SYMBOL}${NUMBER}\\s+and\\s+${SYMBOL}${NUMBER}${NOT_A_SPAN}${UNIT}`,
    'i',
  ).exec(rest);
  if (between) {
    filters.atLeast = digits(between[1], between[2]);
    filters.atMost = digits(between[3], between[4]);
    rest = rest.replace(between[0], ' ');
  }
  for (const [key, words] of BOUNDS) {
    const found = new RegExp(
      `\\b(?:${words})\\s+${SYMBOL}${NUMBER}${NOT_A_SPAN}${UNIT}`,
      'i',
    ).exec(rest);
    if (found && !filters[key]) {
      filters[key] = digits(found[1], found[2]);
      rest = rest.replace(found[0], ' ');
    }
  }
  return { filters, rest };
}

const stripWords = (message: string, patterns: RegExp[]) =>
  patterns.reduce(
    (text, pattern) =>
      text.replace(new RegExp(pattern.source, `g${pattern.flags}`), ' '),
    message,
  );

/** Words after "from" or "for" that are never a vendor's name. */
const NOT_A_VENDOR =
  /^(me|us|it|that|this|them|now|today|approval|review|payment|each\b.*|all\b.*|every\b.*|(the|this|current|my|our|these|those) .*|vendors?|suppliers?|invoices?|bills?|status|amount|total)$/i;

/** Words between a list verb and "invoices": "show acme traders invoices". */
const NAME_BEFORE =
  /\b(?:show|list|find|open)\s+(?:me\s+)?((?:\p{L}[\p{L}\p{N}&.'-]*\s+){1,4})(?:invoices|bills)\b/iu;
/** Words in that position that neither name a vendor nor narrow the list. */
const COMMON_WORDS =
  /^(a|an|all|any|some|of|the|my|our|these|those|this|that|me|latest|recent|new|open|last|current|previous|other|same|matching|uploaded|extracted|duplicate|details?|list|status|total|number|count|vendor|supplier|invoice|pending|paid|unpaid|fully|partially|partly|inr|usd|eur|gbp)$/i;
/** States the search does not know: asked about, never ignored or taken for a vendor. */
const UNKNOWN_STATE =
  /\b(submitted|flagged|reconciled|unreconciled|matched|unmatched|due|void|draft)\s+(?:invoices|bills)\b/i;
function readVendor(cleaned: string): string | undefined {
  const tail = /\b(?:invoices?|bills?)\b(.*)$/i.exec(cleaned)?.[1];
  const after =
    tail && /\b(?:from|for|of|by|vendor|supplier)\s+(.+)$/i.exec(tail)?.[1];
  const before = NAME_BEFORE.exec(cleaned)?.[1]
    .trim()
    .split(/\s+/)
    .filter(
      (word) =>
        !COMMON_WORDS.test(word) && !UNKNOWN_STATE.test(` ${word} invoices`),
    )
    .join(' ');
  const name = (after || before)
    ?.replace(/^\s*(the )?(vendor|supplier)\s+/i, '')
    .replace(/[\s?!.,]+$/, '')
    .replace(/(\s+(in|for|from|during|only|please|alone|are|is|with))+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return name && !NOT_A_VENDOR.test(name) ? name.slice(0, 100) : undefined;
}

/** A file name, "invoice 77", or a word that mixes digits with letters, "-" or "/". */
export function invoiceCode(message: string): string | undefined {
  return invoiceCodes(message)[0];
}

/** Every invoice number or file name in the message, in order, each once. */
export function invoiceCodes(message: string): string[] {
  const words = message
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
  const codes = words.filter(
    (word, index) =>
      /\.(pdf|png|jpe?g)$/i.test(word) ||
      (/\d/.test(word) &&
        (/[\p{L}/-]/u.test(word) ||
          /^(invoice|number|no)$/i.test(words[index - 1] ?? '')) &&
        !/^\d{4}-\d{2}(-\d{2})?$/.test(word) &&
        !/^(q[1-4]|\d+(st|nd|rd|th|k|-days?))$/i.test(word)),
  );
  return [...new Set(codes.map((code) => code.slice(0, 100)))];
}

const one = <T>(patterns: [T, RegExp][], text: string): T[] =>
  patterns.filter(([, pattern]) => pattern.test(text)).map(([key]) => key);

export function readQualifiers(
  message: string,
  today: Date = new Date(),
): Qualifiers {
  const amounts = readAmounts(message);
  const filters: InvoiceSearchQuery = { ...amounts.filters };

  const currencies = one(CURRENCY_PATTERNS, message);
  if (currencies.length === 1) filters.currency = currencies[0];
  const withoutMoney = stripWords(
    amounts.rest,
    CURRENCY_PATTERNS.map(([, pattern]) => pattern),
  )
    .replace(/\b(in|only)\s*(?=$|[?!.,]|\bonly\b)/gi, ' ')
    .replace(/\bonly\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+\b(in)\b\s*([?!.]*)$/i, '$2')
    .trim();

  const period = readPeriod(amounts.rest, today);
  if (period.kind === 'period') filters.period = period.period;

  let statuses = one(STATUS_PATTERNS, message);
  // "waiting to be approved" is not an approved invoice.
  if (statuses.includes('pending_approval')) {
    statuses = statuses.filter((status) => status !== 'approved');
  }
  if (statuses.length === 1) filters.status = statuses[0];
  const payments = one(PAYMENT_PATTERNS, message);
  // "partially paid" also reads as paid; the first match is the precise one.
  if (payments.length) filters.payment = payments[0];

  const uploadScope = UPLOAD_SCOPE.test(message);
  if (uploadScope) filters.scope = 'current_upload';
  const uploaded = !uploadScope && /\bupload(ed)?\b/i.test(message);
  const due = /\bdue\b/i.test(message) && filters.period !== undefined;
  const dateField: DateField | undefined = uploaded
    ? 'uploaded'
    : due
      ? 'due'
      : undefined;
  if (dateField) filters.dateField = dateField;

  const sameVendor = SAME_VENDOR.test(message);
  if (!sameVendor) {
    const cleaned = stripWords(withoutMoney, [
      ...STATUS_PATTERNS.map(([, pattern]) => pattern),
      ...PAYMENT_PATTERNS.slice(0, 3).map(([, pattern]) => pattern),
      UPLOAD_SCOPE,
    ]).replace(period.kind === 'none' ? '' : period.matched, ' ');
    const vendor = readVendor(cleaned.replace(/\s+/g, ' ').trim());
    if (vendor) filters.vendor = vendor;
  }

  const unknown = UNKNOWN_STATE.exec(message)?.[1];
  const problem = unknown
    ? {
        question: `I cannot search for "${unknown}" invoices yet. Which state do you want?`,
        choices: [
          'Which invoices are pending approval?',
          'Which invoices need review?',
          'Show unpaid invoices',
        ],
      }
    : NEGATED.test(message)
      ? {
          question:
            'I cannot search for what invoices are not. Which state do you want?',
          choices: [
            'Which invoices are pending approval?',
            'Which invoices need review?',
            'Show unpaid invoices',
          ],
        }
      : statuses.length > 1 || currencies.length > 1
        ? {
            question:
              'I can filter by one state and one currency at a time. Which one do you mean?',
            choices: [],
          }
        : !statuses.length && /\bpending invoices?\b/i.test(message)
          ? {
              question: 'Pending what: approval, review or payment?',
              choices: [
                'Which invoices are pending approval?',
                'Which invoices need review?',
                'Show unpaid invoices',
              ],
            }
          : undefined;

  return {
    filters,
    unsupportedPeriod:
      period.kind === 'unsupported' ? period.matched : undefined,
    problem,
    sameVendor,
    invoiceCode: invoiceCode(amounts.rest),
    withoutMoney,
  };
}
