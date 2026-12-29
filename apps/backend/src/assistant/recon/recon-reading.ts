// Reads "reconcile", "split" and "unmatch" requests. Runs after either interpreter and before
// the bank and invoice rules, so these words never end in an answer that ignores them.
import type { Reading } from '../chat/interpreter/types';
import { invoiceCodes } from '../search/qualifiers';

const UNMATCH =
  /\b(un-?match|(reverse|undo|remove|cancel) (the |this |that )?(bank )?(match|reconciliation))\b(?!\w)/i;
const RECONCILE = [
  /\breconcile\b/i,
  /\bmatch (it|this|that|them|the (payment|transaction|row))\b/i,
  /\bmatch\b.*\b(with|to|against)\b/i,
  /\b(find|which|what|show)\b.*\bmatching invoices?\b/i,
  /\b(find|which|what)\b.*\binvoices?\b.*\b(for|match(es)?) (this|that|the) (payment|transaction|row|debit)\b/i,
  /\bsplit\b/i,
  /\ballocate\b.*\b(between|across)\b/i,
];
/** The words above also need something on the bank side or an invoice to work on. */
const SUBJECT =
  /\b(it|this|that|them|payment|transaction|row|debit|invoices?|wire|transfer)\b/i;
/** A whole statement, a definition or a history is another question. */
const NOT_ONE_ROW =
  /\b(statement|history|how (do|does|is|are|to)|explain|difference|define|meaning|rate)\b/i;
/** "Which transactions match it?" looks up what is matched; it asks for no action. */
const LOOKUP =
  /\b(which|what|any)\b[^?.]*\b(transactions?|payments|rows|debits)\b[^?.]*\bmatch(es|ed)?\b/i;
const AMOUNT =
  /(\b(inr|usd|eur|gbp|rs\.?)\s?\d|\b\d[\d,]*(\.\d+)?\s?(inr|usd|eur|gbp|rupees|dollars)\b|[$€£₹]\s?\d|\b\d+\.\d{2}\b)/i;

/** Null when the message is none of these and the other rules decide. */
export function readReconciliation(
  message: string,
  reading: Reading,
): Reading | null {
  if (reading.kind === 'intent') {
    const { name } = reading.intent;
    if (name === 'explain_term' || name === 'download_excel') return null;
  }
  const unmatch = UNMATCH.test(message);
  const codes = invoiceCodes(message);
  if (!unmatch) {
    if (NOT_ONE_ROW.test(message) || LOOKUP.test(message)) return null;
    if (!RECONCILE.some((pattern) => pattern.test(message))) return null;
    if (codes.length === 0 && !SUBJECT.test(message)) return null;
    if (AMOUNT.test(message)) {
      return {
        kind: 'clarify',
        question:
          'I cannot set amounts from a message. Leave the amount out and the confirmation shows what would be applied; for another amount use the Reconciliation screen.',
        choices: [],
      };
    }
  }
  return {
    kind: 'intent',
    intent: {
      name: unmatch ? 'unmatch_transaction' : 'reconcile_transaction',
      params: codes.length ? { invoice: codes[0] } : {},
    },
  };
}
