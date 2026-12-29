// Reads a question about the organization's figures without any model, and the follow-up
// that changes only the period, vendor, currency or scope of the previous one.
import type { Reading } from '../chat/interpreter/types';
import { isKpiIntent, type KpiIntent, type KpiQuery } from './kpi.types';
import { readPeriod } from './period';
import { readComparison } from './compare-reading';
import { readQualifiers, UPLOAD_SCOPE } from '../search/qualifiers';

export const KPI_QUESTIONS: Record<KpiIntent, string> = {
  kpi_match_rate: 'What is the match rate?',
  kpi_overdue: 'Which invoices are overdue',
  kpi_outstanding: 'How much is outstanding',
  kpi_top_vendors: 'Who are the top vendors?',
  kpi_invoice_totals: 'How many invoices do we have',
  kpi_paid: 'What is the total paid amount',
  kpi_pending_reconciliation: 'What amount is pending reconciliation',
  kpi_expenses_by_vendor: 'Show total expenses by vendor',
  kpi_monthly_invoices: 'What is our monthly invoice volume',
  kpi_monthly_payments: 'Show monthly payment trends',
  kpi_compare: "Compare this month's expenses with last month",
};

// Order matters: the first pattern that fits wins.
const PATTERNS: [KpiIntent, RegExp][] = [
  [
    'kpi_compare',
    /^(?=.*\b(compare|comparison|versus|vs)\b)(?=.*\b(expenses?|spend(ing)?|spent|costs?|invoiced?|invoices|payments?|paid|outstanding|overdue)\b)/,
  ],
  [
    'kpi_match_rate',
    /\bmatch(ing)? rate\b|\bhow many\b.*\b(transactions?|debits?|bank rows?)\b.*\b(matched|reconciled)\b|\b(percent(age)?|share|proportion)\b.*\breconciled\b/,
  ],
  [
    'kpi_pending_reconciliation',
    /\bpending (bank )?reconciliation\b|\b(unreconciled|unmatched) (amount|value|money)\b|\b(amount|value|money|how much)\b.*\b(unreconciled|unmatched|not (yet )?(been )?reconciled|(left|remaining|pending|waiting|yet|still) to (be )?reconciled?)\b/,
  ],
  [
    'kpi_monthly_payments',
    /\b(payments?|paid)\b.*\b(trends?|monthly|(by|per|each) month|over time)\b|\b(monthly|month by month|month wise)\b.*\b(payments?|paid)\b|\bpayment trends?\b/,
  ],
  [
    'kpi_monthly_invoices',
    /\b(invoices?|expenses?|spend(ing)?)\b.*\b(volume|trends?|monthly|(by|per|each) month|over time)\b|\b(monthly|month by month|month wise)\b.*\b(invoices?|expenses?|spend(ing)?)\b/,
  ],
  [
    'kpi_expenses_by_vendor',
    /\b(expenses?|spend(ing)?|spent|costs?)\b.*\b(by|per|for each|for every) (vendor|supplier)\b|\b(vendor|supplier)[- ]?wise\b.*\b(expenses?|spend)\b/,
  ],
  [
    'kpi_top_vendors',
    /\b(top|largest|biggest|highest)\b.*\b(vendors?|suppliers?)\b|\b(vendors?|suppliers?)\b.*\b(most|top|largest|biggest|highest)\b/,
  ],
  [
    'kpi_paid',
    /\b(total|how much)\b.*(?<!to be )\bpaid\b(?! (invoices?|bills?))|\bpaid (amount|total)\b|\bamount (we )?(have )?paid\b|\btotal payments\b|\bhow many payments\b|\b(show|list|find|view|display|see|give me)\b.*\bpayments\b|\bpayments\b.*\b(made|recorded|received|done)\b|\bpayment details\b|\bwhich invoices (have been|are|were) (fully )?paid\b|\bhow much\b.*\b(did|have|do) (we|i)\b.*\bpay\b/,
  ],
  ['kpi_overdue', /\boverdue\b|\bpast (the )?due( date)?\b/],
  [
    'kpi_outstanding',
    /\boutstanding\b|\bunpaid\b|\b(how much|what)\b.*\b(owe|owed|to pay|to be paid)\b/,
  ],
  [
    'kpi_invoice_totals',
    /\b(how many|how much|total|number of|count of)\b.*\b(invoices?|invoiced|expenses?|spend|spent|billed)\b|\binvoice totals?\b/,
  ],
];

/** Words that show a message builds on the previous answer. */
const FOLLOW_UP =
  /^(and|also|what about|how about|same|only|just|for|from|in|during|which of (them|those|these)|how many of (them|those|these)|of (them|those|these))\b/i;

export const isFollowUp = (message: string): boolean =>
  FOLLOW_UP.test(message.trim());

const GENERIC_NAMES =
  /^((this|the|current|my|our) .*|these.*|all.*|(each|every) .*|vendors?|suppliers?|invoices?|payments?|now|date|me|us|we|you|they|i|it|that|them|20\d{2}(-\d{2})?)$/i;

const VENDOR_AFTER =
  /\b(?:for|from|with|owe(?: to)?|paid to|payments?\s+(?:of|by|to)|(?:what|how) about|(?:with|by) (?:vendor|supplier)|vendor|supplier)\s+(.+)$/i;
/** "How many invoices does Globex have?": the name sits between the verbs. */
const VENDOR_BETWEEN =
  /\b(?:does|do|did|has|have)\s+(.+?)\s+(?:have|got|sent|send|issued?|billed?|invoiced?)\b/i;

/** The vendor the question names, once the period, scope and currency words are taken out. */
function vendorName(message: string, remove: string[]): string | undefined {
  const rest = remove
    .reduce((text, phrase) => text.replace(phrase, ' '), message)
    .replace(/\s+/g, ' ')
    .replace(/[\s?!.,]+$/, '');
  const name = (VENDOR_BETWEEN.exec(rest)?.[1] ?? VENDOR_AFTER.exec(rest)?.[1])
    ?.replace(/^(vendor|supplier)\s+/i, '')
    .replace(/(\s+(in|for|during|from|only|please|alone))+$/i, '')
    .trim();
  return name && !GENERIC_NAMES.test(name) ? name.slice(0, 100) : undefined;
}

const takesVendor = (intent: KpiIntent) =>
  intent !== 'kpi_match_rate' &&
  intent !== 'kpi_top_vendors' &&
  intent !== 'kpi_pending_reconciliation';

const clarify = (question: string, choices: string[]): Reading => ({
  kind: 'clarify',
  question,
  choices,
});

const COMPARE_CHOICES = [
  "Compare this month's expenses with last month",
  "Compare this month's payments with last month",
  "Compare this year's expenses with last year",
];

/** Null when the message is not about a figure, so the other rules may read it. */
export function readKpi(
  message: string,
  previous: KpiQuery | undefined,
  today: Date = new Date(),
): Reading | null {
  const text = message.toLowerCase().replace(/\s+/g, ' ').trim();
  const named = PATTERNS.find(([, pattern]) => pattern.test(text))?.[0];
  const period = readPeriod(message, today);
  const scope = UPLOAD_SCOPE.exec(message)?.[0];
  const { filters, withoutMoney } = readQualifiers(message, today);
  const vendor = vendorName(withoutMoney, [
    ...(period.kind === 'none' ? [] : [period.matched]),
    ...(scope ? [scope] : []),
  ]);

  let intent = named;
  if (!intent) {
    const changesSomething =
      period.kind !== 'none' || vendor || scope || filters.currency;
    if (!previous || !isFollowUp(message) || !changesSomething) return null;
    intent = previous.intent;
  }

  if (intent === 'kpi_compare' && named) return comparison(message, today);

  if (period.kind === 'unsupported') {
    return clarify(
      `I cannot report on "${period.matched}" yet. Which period do you mean?`,
      ['this month', 'last month', 'this year', 'all time'].map(
        (choice) => `${KPI_QUESTIONS[intent].replace('?', '')} ${choice}`,
      ),
    );
  }

  const params: Record<string, string> = {};
  if (period.kind === 'period') params.period = period.period;
  if (vendor && takesVendor(intent)) params.vendor = vendor;
  if (vendor && intent === 'kpi_pending_reconciliation') {
    return clarify(
      'Bank rows are not linked to a vendor, so I cannot narrow this figure by one.',
      [KPI_QUESTIONS[intent]],
    );
  }
  if (filters.currency) params.currency = filters.currency;
  if (scope) params.scope = 'current_upload';
  return { kind: 'intent', intent: { name: intent, params } };
}

function comparison(message: string, today: Date): Reading {
  if (/\b(outstanding|overdue)\b/i.test(message)) {
    return clarify(
      'I can compare expenses or payments between two periods, not balances. Which do you want?',
      COMPARE_CHOICES,
    );
  }
  const read = readComparison(message, today);
  if (read.kind === 'unsupported') {
    return clarify(
      `I cannot report on "${read.matched}" yet. Which periods do you mean?`,
      COMPARE_CHOICES,
    );
  }
  if (read.kind === 'unclear') {
    return clarify('Which two periods should I compare?', COMPARE_CHOICES);
  }
  const scope = UPLOAD_SCOPE.exec(message)?.[0];
  const { filters, withoutMoney } = readQualifiers(message, today);
  // Words left around the periods ("this month with last month") are not part of a name.
  const vendor = vendorName(withoutMoney, [
    ...read.matched,
    ...(scope ? [scope] : []),
  ])
    ?.replace(/(^|\s+)(with|and|vs\.?|versus|to|against)(?=\s|$)/gi, ' ')
    .trim();
  const params: Record<string, string> = {
    period: read.period,
    compareTo: read.compareTo,
    measure: /\b(payments?|paid)\b/i.test(message) ? 'paid' : 'expenses',
  };
  if (vendor) params.vendor = vendor;
  if (filters.currency) params.currency = filters.currency;
  if (scope) params.scope = 'current_upload';
  return { kind: 'intent', intent: { name: 'kpi_compare', params } };
}

/** "Which of them are overdue?": the words that point back at the figure just shown. */
const POINTS_BACK = /\b(of|among|from|in) (them|those|these)\b/i;

/**
 * A follow-up about the same figure keeps what it did not change. A question that points back
 * at the figure ("which of them are overdue?") asks a different figure about the same records,
 * so it keeps the vendor, period, currency and scope but not the comparison.
 */
export function inheritFrom(
  message: string,
  reading: Reading,
  previous: KpiQuery | undefined,
): Reading {
  if (!previous || reading.kind !== 'intent' || !isFollowUp(message)) {
    return reading;
  }
  const sameFigure = reading.intent.name === previous.intent;
  if (
    !sameFigure &&
    !(POINTS_BACK.test(message) && isKpiIntent(reading.intent.name))
  ) {
    return reading;
  }
  const { period, compareTo, measure, vendor, currency, scope } = previous;
  const kept = Object.fromEntries(
    Object.entries(
      sameFigure
        ? { period, compareTo, measure, vendor, currency, scope }
        : {
            period,
            vendor: takesVendor(reading.intent.name as KpiIntent)
              ? vendor
              : undefined,
            currency,
            scope,
          },
    ).filter(([, value]) => value),
  ) as Record<string, string>;
  return {
    kind: 'intent',
    intent: {
      name: reading.intent.name,
      params: { ...kept, ...reading.intent.params },
    },
  };
}

/**
 * A request to see or count payments is answered by the paid figure, whichever other figure a
 * model picked for it ("list of payments of Acme" is not the monthly trend). Only the choice of
 * figure is corrected; what the model understood about the vendor, period, currency and scope
 * is kept where the rules did not read it.
 */
export function preferPaymentList(
  message: string,
  reading: Reading,
  previous: KpiQuery | undefined,
): Reading {
  if (reading.kind === 'intent' && reading.intent.name === 'kpi_paid') {
    return reading;
  }
  const ruled = readKpi(message, previous);
  if (
    ruled?.kind !== 'intent' ||
    ruled.intent.name !== 'kpi_paid' ||
    (reading.kind !== 'intent' && reading.kind !== 'unsupported')
  ) {
    return reading;
  }
  const modelParams: Record<string, string> =
    reading.kind === 'intent' ? reading.intent.params : {};
  const kept = Object.fromEntries(
    ['vendor', 'period', 'currency', 'scope']
      .filter((key) => modelParams[key])
      .map((key) => [key, modelParams[key]]),
  );
  return {
    kind: 'intent',
    intent: {
      name: 'kpi_paid',
      params: { ...kept, ...ruled.intent.params },
    },
  };
}
