/**
 * One line per report, keyed by the report `type`. The API sends a title but no
 * description, so the wording lives here; an unknown type simply has none.
 */
const DESCRIPTIONS: Record<string, string> = {
  invoices: 'Every invoice with its vendor, dates, totals and status.',
  'all-details':
    'All extracted data: invoice, vendor, customer, tax and every line item, ready to download.',
  duplicates: 'Invoices flagged as possible or confirmed duplicates.',
  tax: 'Tax amounts on invoices, totalled per currency.',
  vendors: 'Each vendor with what was invoiced, paid and is still outstanding.',
  payments: 'Payments recorded, with how much of each is applied to invoices.',
  outstanding: 'Invoices that still have money owing.',
  paid: 'Invoices that are fully paid.',
  unpaid: 'Invoices with no payment recorded yet.',
  reconciliation: 'How bank statement rows were matched, per statement.',
  unmatched: 'Bank transactions that are not matched to a payment yet.',
};

export const reportDescription = (type: string): string | undefined => DESCRIPTIONS[type];
