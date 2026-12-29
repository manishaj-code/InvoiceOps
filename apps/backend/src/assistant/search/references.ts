// Words that point back at the conversation, and questions about one invoice.
import type { Reading } from '../chat/interpreter/types';
import { readAspect, type Aspect } from '../detail/aspects';
import { invoiceCode } from './qualifiers';

const POINTS_BACK =
  /\b(it|its|this invoice|that invoice|this one|that one|(the )?(previous|last|same) invoice)\b/i;

/** True for "it", "this invoice", "the previous invoice". */
export const refersToInvoice = (message: string): boolean =>
  POINTS_BACK.test(message);

// Questions that name no invoice and do not say "it". They are matched against the whole
// message, so a question about all records ("total outstanding") is never taken for one.
const OF_ONE_RECORD: [Aspect, RegExp][] = [
  [
    'tax',
    /^(what is|how much is) (the )?(gst|cgst|sgst|igst|vat|tax)( amount)?$/,
  ],
  ['vendor', /^who is (the )?(vendor|supplier)$/],
  ['due_date', /^(what is|when is) (the )?(invoice )?due date$/],
  ['payment', /^what is (the )?payment (status|reference)$/],
];
// These also read as a figure or a list, so they mean one invoice only while one is selected.
const OF_THE_SELECTED: [Aspect, RegExp][] = [
  ['outstanding', /^how much is (still )?(outstanding|left to pay|due)$/],
  [
    'reconciliation',
    /^(show|view|see)( me)? (the )?matching (bank )?transactions?$/,
  ],
  ['overview', /^(show|open|view|see)( me)? (the )?invoice document$/],
];

const plain = (message: string): string =>
  message
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const match = (patterns: [Aspect, RegExp][], message: string) =>
  patterns.find(([, pattern]) => pattern.test(plain(message)))?.[0] ?? null;

/** What a question without a named invoice asks of the one just shown; null otherwise. */
export const readSelectedQuestion = (message: string): Aspect | null =>
  match(OF_ONE_RECORD, message) ?? match(OF_THE_SELECTED, message);

/** A question about one invoice, or null when the message is not one. */
export function readOneInvoice(message: string): Reading | null {
  const code = invoiceCode(message);
  if (!code && !refersToInvoice(message)) {
    const aspect = match(OF_ONE_RECORD, message);
    return aspect
      ? {
          kind: 'intent',
          intent: { name: 'invoice_detail', params: { aspect } },
        }
      : null;
  }
  const aspect = readAspect(message);
  if (!aspect) return null;
  return {
    kind: 'intent',
    intent: {
      name: 'invoice_detail',
      params: code ? { invoice: code, aspect } : { aspect },
    },
  };
}
