// How much of a figure to show: only the number, or the records behind it too. Decided here,
// once, from the whole question, so every answer follows the same rule. The language model
// never decides what is shown; it can only help read which figure was asked for.
import { isFollowUp } from './kpi-rules';
import type { KpiDetail, KpiIntent } from './kpi.types';

/** Asks for a quantity: a total, a count or an amount. Wins over any list wording. */
const QUANTITY =
  /\b(how (many|much)|total|sum|count|number of|overall|in total|altogether)\b/;
/** Asks to see the records: "show", "list", "which invoices", "payment details". */
const RECORDS =
  /\b(show|list|find|display|view|see|give me|details?)\b|\b(which|what)\b.*\b(invoices?|bills?|payments?)\b|\bwhich (of (them|those|these)|ones?)\b/;

/** The figures whose records can be asked for; the others are answered by their figures. */
export const LISTABLE: readonly KpiIntent[] = [
  'kpi_overdue',
  'kpi_outstanding',
  'kpi_paid',
  'kpi_invoice_totals',
];

export function readDetail(message: string, previous?: KpiDetail): KpiDetail {
  const text = message.toLowerCase().replace(/\s+/g, ' ').trim();
  if (QUANTITY.test(text)) return 'summary';
  if (RECORDS.test(text)) return 'records';
  // "and last month?" asks for the same kind of answer again.
  return isFollowUp(message) && previous ? previous : 'summary';
}
