// What a question about one invoice is after. The card always shows everything; the aspect
// only picks the sentence that answers the question first.

export const ASPECTS = [
  'overview',
  'amount',
  'tax',
  'vendor',
  'due_date',
  'status',
  'payment',
  'approver',
  'outstanding',
  'reconciliation',
  'lines',
  'ship_to',
] as const;
export type Aspect = (typeof ASPECTS)[number];

// The first match wins, so the narrower wording comes first: "approved by" is about the
// approver, not the state, and "payment reference" is not a bank match.
const PATTERNS: [Aspect, RegExp][] = [
  ['ship_to', /\b(ship(ping|ped)?|deliver(y|ed)?)[\s-]*(to|address)\b/i],
  [
    'approver',
    /\bwho\b.*\b(approv\w*|reject\w*|submit\w*)|\b(approved|rejected|submitted) by\b|\bapprov(al|er) history\b|\bapprover\b/i,
  ],
  [
    'reconciliation',
    /\breconcil\w*|\bbank\b|\btransactions?\b|\bmatch(es|ed)?\b/i,
  ],
  [
    'outstanding',
    /\boutstanding\b|\bowe[ds]?\b|\bbalance\b|\bleft to pay\b|\bstill (due|to pay|unpaid)\b/i,
  ],
  ['tax', /\b(gst|cgst|sgst|igst|vat|tax)\b(?![\s-]*(invoice|id\b))/i],
  ['lines', /\bline items?\b|\bitems\b/i],
  // "all extracted details" asks for the record, not whether it was extracted.
  [
    'overview',
    /\b(all|extracted)( extracted)? (details|fields|data|information)\b/i,
  ],
  ['payment', /\b(paid|payments?|reference)\b/i],
  ['due_date', /\b(over)?due\b/i],
  ['status', /\b(status|approv\w*|reject\w*|uploaded|extracted)\b/i],
  ['vendor', /\b(vendor|supplier)\b|\bwho is it from\b/i],
  ['amount', /\b(total|amount|subtotal|value|how much)\b/i],
  ['overview', /\b(show|open|view|see|details?|about)\b/i],
];

/** Null when the message asks nothing an invoice record can answer. */
export const readAspect = (message: string): Aspect | null =>
  PATTERNS.find(([, pattern]) => pattern.test(message))?.[0] ?? null;
