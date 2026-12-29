// Checks a reading against the filters the message states. A list or count question with
// filters becomes an invoice search; a filter the chosen answer cannot apply becomes a
// clarification. Runs after either interpreter.
import type { IntentName } from '../chat/intents';
import type { Reading } from '../chat/interpreter/types';
import { isKpiIntent } from '../kpi/kpi.types';
import { isFollowUp, KPI_QUESTIONS } from '../kpi/kpi-rules';
import { readQualifiers, type Qualifiers } from './qualifiers';
import { readOneInvoice, refersToInvoice } from './references';
import { searchSchema, type InvoiceSearchQuery } from './search.types';

const NEXT_PAGE =
  /^(show )?(me )?(the )?(next( page)?|more)( invoices| results)?( please)?[.?!\s]*$/i;
/** Asks to see or count invoices. */
const LIST_WORDING =
  /\b(show|list|find|which|display|search|get)\b.*\b(invoices?|bills?)\b/i;
const COUNT_WORDING = /\b(how many|how much|total|number of|count of)\b/i;
const ALL_INVOICES = /\b(all|every) (the |my |our )?(invoices?|bills?)\b/i;
const MENTIONS_INVOICES = /\b(invoices?|bills?)\b/i;
const TWO_CURRENCIES =
  /(\b(inr|usd|eur|gbp|rupees|dollars|euros|pounds)\b|[₹$€£]).*(\b(and|or|vs|versus)\b).*(\b(inr|usd|eur|gbp|rupees|dollars|euros|pounds)\b|[₹$€£])/i;

const find = (query: InvoiceSearchQuery): Reading => {
  const params = Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined),
  ) as Record<string, string>;
  const parsed = searchSchema.safeParse(params);
  return parsed.success
    ? { kind: 'intent', intent: { name: 'find_invoices', params } }
    : {
        kind: 'clarify',
        question: 'I could not use one of those filters. Please rephrase it.',
        choices: [],
      };
};

const clarify = (question: string, choices: string[] = []): Reading => ({
  kind: 'clarify',
  question,
  choices,
});

/** Filters that narrow records; a status word alone can be part of another question. */
const narrowing = ({ filters, sameVendor }: Qualifiers) =>
  Boolean(
    filters.vendor ||
    sameVendor ||
    filters.currency ||
    filters.over ||
    filters.under ||
    filters.atLeast ||
    filters.atMost ||
    filters.period,
  );

const money = ({ filters }: Qualifiers) =>
  Boolean(
    filters.currency ||
    filters.over ||
    filters.under ||
    filters.atLeast ||
    filters.atMost,
  );

/** Whether a list or count question states something only a search can apply. */
function needsSearch(name: IntentName | null, q: Qualifiers, message: string) {
  const { status, payment, dateField } = q.filters;
  const stated =
    Boolean(status || payment || dateField) ||
    money(q) ||
    ALL_INVOICES.test(message);
  // The invoice totals figure applies a period and a vendor itself.
  if (name === 'kpi_invoice_totals') return stated;
  return stated || narrowing(q);
}

function search(reading: Reading, q: Qualifiers): Reading {
  if (q.unsupportedPeriod) {
    return clarify(
      `I cannot search by "${q.unsupportedPeriod}" yet. Which period do you mean?`,
      ['Show invoices dated this month', 'Show invoices dated this year'],
    );
  }
  if (q.problem) return clarify(q.problem.question, q.problem.choices);
  const chosen =
    reading.kind === 'intent' && reading.intent.name === 'find_invoices'
      ? reading.intent.params
      : {};
  return find({ ...(chosen as InvoiceSearchQuery), ...q.filters });
}

const WHAT: Partial<Record<IntentName, string>> = {
  show_reconciliation: 'bank rows',
  show_upload_status: 'the upload status',
  download_excel: 'the Excel file',
};

export function applySearchRules(
  message: string,
  reading: Reading,
  previous: InvoiceSearchQuery | undefined,
  today: Date = new Date(),
): Reading {
  if (previous && NEXT_PAGE.test(message.trim())) {
    return find({
      ...previous,
      page: String(Number(previous.page ?? '1') + 1),
    });
  }
  const q = readQualifiers(message, today);
  const name = reading.kind === 'intent' ? reading.intent.name : null;

  const changes = Object.keys(q.filters).length > 0 || q.sameVendor;
  if (
    previous &&
    isFollowUp(message) &&
    changes &&
    (name === null || name === 'find_invoices' || name === 'show_invoices')
  ) {
    return find({ ...previous, page: undefined, ...q.filters });
  }

  const listed =
    name === 'show_invoices' ||
    name === 'find_invoices' ||
    name === 'kpi_invoice_totals' ||
    (name === null &&
      MENTIONS_INVOICES.test(message) &&
      (LIST_WORDING.test(message) || COUNT_WORDING.test(message)));

  if (name && isKpiIntent(name)) {
    if (q.invoiceCode || refersToInvoice(message)) {
      // One invoice was asked about: a figure over all invoices would mislead.
      return readOneInvoice(message) ?? reading;
    }
    if (
      (name === 'kpi_overdue' || name === 'kpi_outstanding') &&
      LIST_WORDING.test(message) &&
      money(q)
    ) {
      return search(reading, q);
    }
  } else if (
    (q.invoiceCode || refersToInvoice(message)) &&
    (name === null || name === 'show_invoices' || name === 'invoice_detail')
  ) {
    // One invoice: the wording says what is asked, whichever interpreter read it. A
    // clarification stays one.
    return name ? (readOneInvoice(message) ?? reading) : reading;
  }

  if (listed && needsSearch(name, q, message)) return search(reading, q);
  if (listed && (q.problem || q.unsupportedPeriod)) return search(reading, q);
  if (reading.kind !== 'intent' || listed) return reading;

  if (reading.kind === 'intent' && name && isKpiIntent(name)) {
    const { over, under, atLeast, atMost, status, currency } = q.filters;
    const byAmount = Boolean(over || under || atLeast || atMost);
    if (byAmount || (status && name !== 'kpi_match_rate')) {
      return clarify(
        'I cannot filter this figure by amount or state. You can search invoices with those filters.',
        [KPI_QUESTIONS[name]],
      );
    }
    if (TWO_CURRENCIES.test(message)) {
      return clarify(
        'I can filter by one currency at a time. Which one do you mean?',
        [],
      );
    }
    // A figure applies the currency the person typed, whichever interpreter read it.
    return currency
      ? {
          kind: 'intent',
          intent: {
            name,
            params: { ...reading.intent.params, currency },
          },
        }
      : reading;
  }
  if (
    name === 'show_help' ||
    name === 'explain_term' ||
    !narrowing(q) ||
    (q.invoiceCode && !money(q))
  ) {
    return reading;
  }
  return clarify(
    `I cannot filter ${WHAT[name!] ?? 'this'} by vendor, amount, currency or period yet. You can search invoices with those filters.`,
    ['Show all invoices'],
  );
}
