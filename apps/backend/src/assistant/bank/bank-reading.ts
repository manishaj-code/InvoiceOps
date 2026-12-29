// Reads a question about bank rows. Runs after either interpreter, like the invoice search
// rules, so a filter the person typed is applied or asked about whichever one read it.
import type { Reading } from '../chat/interpreter/types';
import { isFollowUp } from '../kpi/kpi-rules';
import { readQualifiers, invoiceCode } from '../search/qualifiers';
import { readOneInvoice, refersToInvoice } from '../search/references';
import {
  bankSearchSchema,
  type BankSearchQuery,
  type BankState,
} from './bank.types';

/** Words that mean rows of a bank statement, not recorded payments or invoices. */
const BANK_ROWS =
  /\b(transactions?|bank (rows?|entries|lines|payments?|debits?|credits?)|debits?|credits|deposits?|(outgoing|incoming)( bank)? (payments?|amounts?|money|total)|money (in|out)|(unmatched|unreconciled) payments?|payments? (that )?(are |is |were )?(still )?(unmatched|unreconciled|not (yet )?(been )?(matched|reconciled)))\b/i;
const POINTS_AT_ROW =
  /\b(that|this|the same) (payment|transaction|debit|credit|bank (row|entry|transaction|payment))\b|\bthat row\b/i;
const SAME_REFERENCE = /\bsame (payment |bank |transaction )?reference\b/i;
const NAMED_REFERENCE =
  /\breference\s+(?:number\s+|no\.?\s+)?["']?([A-Za-z0-9][A-Za-z0-9/_-]*\d[A-Za-z0-9/_-]*)/i;
const HISTORY =
  /\b(reconciliation|matching|match) history\b|\bhistory of (the )?(reconciliation|matching|matches)\b|\bwho (confirmed|rejected|reversed)\b/i;
/** Asking to do something: the statement and confirmation cards handle that. */
const ACTION =
  /\b(confirm|reject|reverse|unmatch|record|allocate|run matching|find matches|match (it|this|that|them))\b/i;
const EXPLAIN =
  /\b(explain|define|defined|definition|meaning|difference|match(ing)? rate|how (is|are)|calculated)\b/i;
const WANTS_A_LIST =
  /\b(all|every|how many|how much|total|sum|number of|count of|list|search|find)\b/i;
const NEXT_PAGE =
  /^(show )?(me )?(the )?(next( page)?|more)( transactions| rows| results)?( please)?[.?!\s]*$/i;
const UPLOADED_STATEMENT =
  /\b((this|the|my|current) (uploaded )?(bank )?statement|uploaded (bank )?statement|in this chat)\b/i;

const STATES: [BankState, RegExp][] = [
  ['partially_matched', /\b(partially|partly|part)[ -](matched|reconciled)\b/i],
  [
    'unmatched',
    /\b(unmatched|unreconciled|not (yet )?(been )?(matched|reconciled)|no (invoice )?match(es)?)\b/i,
  ],
  ['suggested', /\b(suggested|suggestions?|to (be )?(reviewed|confirmed))\b/i],
  ['matched', /\b(matched|reconciled)\b/i],
];
const OUTGOING = /\b(outgoing|money out|debits?|paid out|spent)\b/i;
const INCOMING =
  /\b(incoming|money in|received|receipts?|credits?|deposits?)\b/i;
const OTHER_NEGATION = /\b(except|excluding|without|other than)\b/i;
const PAYEE = /\b(?:to|from|containing|mentioning)\s+(.+)$/i;
/** Words after "to" or "from" that name nobody. */
const NOBODY =
  /^((the |this |my |our |current |uploaded )*(bank |statement|upload|account|review|be\b|confirm|match).*|me|us|it|them|date|now)$/i;
const TRAILING = /(\s+(in|for|from|during|only|please|are|is|statement))+$/i;

const intent = (
  name:
    | 'find_transactions'
    | 'transaction_detail'
    | 'same_reference'
    | 'reconciliation_history',
  params: Record<string, string> = {},
): Reading => ({ kind: 'intent', intent: { name, params } });

const clarify = (question: string, choices: string[] = []): Reading => ({
  kind: 'clarify',
  question,
  choices,
});

const search = (query: BankSearchQuery): Reading => {
  const params = Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined),
  ) as Record<string, string>;
  return bankSearchSchema.safeParse(params).success
    ? intent('find_transactions', params)
    : clarify('I could not use one of those filters. Please rephrase it.');
};

/** The filters the message states, or the question to ask when one cannot be applied. */
function readFilters(
  message: string,
  today: Date,
): { filters: BankSearchQuery } | { ask: Reading } {
  const q = readQualifiers(message, today);
  if (q.unsupportedPeriod) {
    return {
      ask: clarify(
        `I cannot search bank rows by "${q.unsupportedPeriod}" yet. Which period do you mean?`,
        ['Show all transactions this month', 'Show all transactions this year'],
      ),
    };
  }
  const states = STATES.filter(([, pattern]) => pattern.test(message)).map(
    ([state]) => state,
  );
  // "partially matched" and "not matched" also read as matched; the first one is precise.
  const state = states[0];
  if (OTHER_NEGATION.test(message)) {
    return {
      ask: clarify(
        'I cannot search for what bank rows are not. Which rows do you want?',
        ['Show all unmatched transactions', 'Show all transactions'],
      ),
    };
  }
  const { currency, over, under, atLeast, atMost, period } = q.filters;
  if (/\b(inr|usd|eur|gbp)\b.*\b(inr|usd|eur|gbp)\b/i.test(message)) {
    return {
      ask: clarify('I can filter by one currency at a time. Which one?'),
    };
  }

  const out = OUTGOING.test(message);
  const into = INCOMING.test(message);
  // Money in is never matched to an invoice, so a matching state means money out.
  const direction =
    out !== into ? (out ? 'outgoing' : 'incoming') : state && 'outgoing';

  const named = PAYEE.exec(q.withoutMoney)?.[1]
    ?.replace(/[\s?!.,]+$/, '')
    .replace(TRAILING, '')
    .trim();
  const text =
    named && !NOBODY.test(named) && !hasPeriodWords(named, today)
      ? named.slice(0, 100)
      : undefined;

  return {
    filters: {
      state,
      direction,
      currency,
      over,
      under,
      atLeast,
      atMost,
      period,
      text,
      scope: UPLOADED_STATEMENT.test(message) ? 'current_upload' : undefined,
    },
  };
}

const hasPeriodWords = (text: string, today: Date) =>
  readQualifiers(text, today).filters.period !== undefined ||
  /^\d{4}\b/.test(text);

const states = (filters: BankSearchQuery) =>
  Object.values(filters).some((value) => value !== undefined);

/**
 * The reading for a question about bank rows, or null when the message is not one and the
 * other rules decide.
 */
export function readBankQuestion(
  message: string,
  reading: Reading,
  previous: BankSearchQuery | undefined,
  today: Date = new Date(),
): Reading | null {
  const name = reading.kind === 'intent' ? reading.intent.name : null;
  if (name === 'explain_term' || name === 'download_excel') return null;

  if (previous && NEXT_PAGE.test(message.trim())) {
    return search({
      ...previous,
      page: String(Number(previous.page ?? '1') + 1),
    });
  }
  if (SAME_REFERENCE.test(message)) {
    const code = invoiceCode(message);
    return intent('same_reference', code ? { invoice: code } : {});
  }
  // Before invoice numbers are looked for: a reference looks like one.
  const reference = NAMED_REFERENCE.exec(message)?.[1];
  if (reference) return search({ reference });

  const aboutRows = BANK_ROWS.test(message);
  if (invoiceCode(message) || refersToInvoice(message)) {
    // "Which bank transactions match INV-1?" is a question about that invoice.
    return aboutRows ? readOneInvoice(message) : null;
  }
  if (EXPLAIN.test(message)) return null;
  if (POINTS_AT_ROW.test(message)) {
    return /\b(record|allocate|confirm|reject)\b/i.test(message)
      ? null
      : intent('transaction_detail');
  }
  if (HISTORY.test(message)) {
    return intent(
      'reconciliation_history',
      UPLOADED_STATEMENT.test(message) ? { scope: 'current_upload' } : {},
    );
  }
  if (ACTION.test(message)) return null;

  if (previous && isFollowUp(message)) {
    const read = readFilters(message, today);
    if ('ask' in read) return read.ask;
    const changed = Object.fromEntries(
      Object.entries(read.filters).filter(([, value]) => value !== undefined),
    ) as BankSearchQuery;
    // "and last month?" after a list of rows; an invoice question is not a follow-up of it.
    if (states(changed) && !/\b(invoices?|bills?|vendors?)\b/i.test(message)) {
      return search({ ...previous, page: undefined, ...changed });
    }
  }

  // A count of matched rows stays the match rate figure, unless it is narrowed further.
  if (!aboutRows && name !== 'find_transactions') return null;
  const read = readFilters(message, today);
  if ('ask' in read) return read.ask;
  const { state, direction, scope, ...narrowing } = read.filters;
  if (name === 'kpi_match_rate' && !narrowing.currency && !narrowing.over) {
    return null;
  }
  const chosen =
    reading.kind === 'intent' && reading.intent.name === 'find_transactions'
      ? (reading.intent.params as BankSearchQuery)
      : {};
  const stated = states({ state, direction, ...narrowing });
  if (!stated && name !== 'find_transactions' && !WANTS_A_LIST.test(message)) {
    // "show my bank statement" keeps its summary and the rows to handle.
    return null;
  }
  const filters = Object.fromEntries(
    Object.entries({ state, direction, scope, ...narrowing }).filter(
      ([, value]) => value !== undefined,
    ),
  );
  return search({ ...chosen, ...filters });
}
