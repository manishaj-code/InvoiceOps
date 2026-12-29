// Fixed, human-written definitions. The same text is given in every AWS mode: the language
// model is never asked to explain a financial term.
import type { Term } from './intents';

export interface Definition {
  title: string;
  definition: string;
  notes: string[];
}

export const GLOSSARY: Record<Term, Definition> = {
  paid_vs_reconciled: {
    title: 'Paid versus reconciled',
    definition:
      'Paid means a payment has been recorded in InvoiceOps and allocated to the invoice. Reconciled means that payment has been matched to a transaction on a bank statement.',
    notes: [
      'An invoice can be paid but not yet reconciled: the payment is recorded, but nobody has confirmed it on a bank statement.',
      'Recording a payment does not send money. It only records that a payment was made.',
      'Reconciling an existing payment links it to the bank transaction. It never creates a second payment.',
    ],
  },
  match_rate: {
    title: 'Match rate',
    definition:
      'The number of distinct outgoing bank debit transactions with a confirmed reconciliation, divided by the number of outgoing debit transactions in the selected period.',
    notes: [
      'Both numbers are shown with the rate. When there are no outgoing debits in the period, the rate is N/A.',
      'Bank fees and other debits that are not payments cannot be told apart yet, so they stay in the count.',
    ],
  },
  overdue: {
    title: 'Overdue invoices',
    definition:
      'Approved invoices whose due date is before the reporting date and that still have a balance to pay.',
    notes: [
      'Partly paid invoices are included. Fully paid, void, cancelled and rejected invoices are not.',
      'Amounts are shown separately for each currency and are never converted or added together.',
    ],
  },
  propose_vs_confirm: {
    title: 'Proposed versus confirmed',
    definition:
      'A proposal is a suggestion made by the assistant. Nothing changes in your records until a person confirms it.',
    notes: [
      'The reconciliation proposals for your upload are suggestions only.',
      'Confirming an action is a separate step and is recorded in the audit history.',
    ],
  },
};
