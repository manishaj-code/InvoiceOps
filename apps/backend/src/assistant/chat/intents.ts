// The only things the chat can do (docs/plan/phase-13-ai-assistant-chat.md).
// Both interpreters, the rule-based one and the language model, choose from this list, and
// every choice is checked against it again before anything runs. The model never adds one.
import { z } from 'zod';
import { isPeriod, PERIOD_HELP } from '../kpi/period';
import {
  SEARCH_CURRENCIES,
  SEARCH_PARAMS,
  searchSchema,
} from '../search/search.types';
import { COMPARE_MEASURES } from '../kpi/kpi.types';
import { ASPECTS } from '../detail/aspects';
import { BANK_SEARCH_PARAMS, bankSearchSchema } from '../bank/bank.types';

export const TERMS = [
  'paid_vs_reconciled',
  'match_rate',
  'overdue',
  'propose_vs_confirm',
] as const;
export type Term = (typeof TERMS)[number];

export interface IntentDefinition {
  name: string;
  /** Read by the language model; keep it plain and specific. */
  description: string;
  /** Parameter name -> what it holds. Empty when the intent takes none. */
  params: Record<string, string>;
  /** An optional parameter the question did not give is simply absent. */
  schema: z.ZodType<Partial<Record<string, string>>>;
}

const noParams = z.object({}).strict();

// The invoice the person named. Left out when the question names none.
const invoiceParam = {
  invoice: 'the invoice number or file name the user named, if they named one',
};
const aboutInvoice = z
  .object({ invoice: z.string().trim().min(1).max(100).optional() })
  .strict();

// Parameters of the KPI intents. All optional: without them the figure covers everything.
const period = z.string().refine(isPeriod).optional();
const vendor = z.string().trim().min(1).max(100).optional();
const scope = z.literal('current_upload').optional();
const periodParam = {
  period: `the period asked about, as one of: ${PERIOD_HELP}`,
};
const vendorParam = {
  vendor: 'the vendor name the user named, if they named one',
};
const scopeParam = {
  scope: 'current_upload only when the user means just the files of this chat',
};
const currency = z.enum(SEARCH_CURRENCIES).optional();
const currencyParam = {
  currency: `one of: ${SEARCH_CURRENCIES.join(', ')}, only if the user named one`,
};
const kpiAll = z.object({ period, vendor, currency, scope }).strict();
const kpiNoVendor = z.object({ period, currency, scope }).strict();
const kpiCompare = z
  .object({
    period,
    compareTo: period,
    measure: z.enum(COMPARE_MEASURES).optional(),
    vendor,
    currency,
    scope,
  })
  .strict();
const everyKpiParam = {
  ...periodParam,
  ...vendorParam,
  ...currencyParam,
  ...scopeParam,
};
const noVendorParams = { ...periodParam, ...currencyParam, ...scopeParam };

export const INTENTS = [
  {
    name: 'show_help',
    description: 'The user asks what the assistant can do or what to ask',
    params: {},
    schema: noParams,
  },
  {
    name: 'explain_term',
    description:
      'The user asks what a term means or how a measure is defined or calculated',
    params: { term: `one of: ${TERMS.join(', ')}` },
    schema: z.object({ term: z.enum(TERMS) }).strict(),
  },
  {
    name: 'show_upload_status',
    description:
      'The user asks about the progress or result of the files uploaded in this chat',
    params: {},
    schema: noParams,
  },
  {
    name: 'download_excel',
    description:
      'The user wants the Excel file of the details extracted from the files uploaded in this chat',
    params: {},
    schema: noParams,
  },
  {
    name: 'show_invoices',
    description:
      'The user wants to see the invoices, or one invoice, with their current state',
    params: invoiceParam,
    schema: aboutInvoice,
  },
  {
    name: 'invoice_detail',
    description:
      'The user asks about one invoice: its details or document, amount, tax, vendor, due date, state, payment, approver, outstanding amount, bank match, line items or ship-to address',
    params: {
      ...invoiceParam,
      aspect: `what is asked, one of: ${ASPECTS.join(', ')}`,
    },
    schema: z
      .object({
        invoice: z.string().trim().min(1).max(100).optional(),
        aspect: z.enum(ASPECTS).optional(),
      })
      .strict(),
  },
  {
    name: 'find_invoices',
    description:
      'The user wants to search or count invoices by state, payment, vendor, amount, currency or date',
    params: SEARCH_PARAMS,
    schema: searchSchema,
  },
  {
    name: 'explain_review',
    description:
      'The user asks why an invoice needs review or what is wrong with it, or why it cannot be submitted or approved',
    params: invoiceParam,
    schema: aboutInvoice,
  },
  {
    name: 'show_duplicates',
    description:
      'The user asks whether invoices are duplicates or wants to compare a possible duplicate',
    params: invoiceParam,
    schema: aboutInvoice,
  },
  {
    name: 'submit_invoice',
    description:
      'The user wants to submit an invoice for approval. A confirmation is shown first',
    params: invoiceParam,
    schema: aboutInvoice,
  },
  {
    name: 'approve_invoice',
    description:
      'The user wants to approve an invoice. A confirmation is shown first',
    params: invoiceParam,
    schema: aboutInvoice,
  },
  {
    name: 'show_reconciliation',
    description:
      'The user wants the bank statement and its rows: what is matched, to confirm or reject a match, to record a payment from a bank row or to allocate one',
    params: {},
    schema: noParams,
  },
  {
    name: 'reconcile_transaction',
    description:
      'The user wants to reconcile, match or split a bank transaction with one or more invoices, or find the invoice a payment is for',
    params: invoiceParam,
    schema: aboutInvoice,
  },
  {
    name: 'unmatch_transaction',
    description:
      'The user wants to unmatch a bank transaction or reverse a confirmed match',
    params: invoiceParam,
    schema: aboutInvoice,
  },
  {
    name: 'find_transactions',
    description:
      'The user wants to list, filter, count or total the rows of bank statements',
    params: BANK_SEARCH_PARAMS,
    schema: bankSearchSchema,
  },
  {
    name: 'transaction_detail',
    description:
      'The user asks about the bank transaction just shown: that payment, that row',
    params: {},
    schema: noParams,
  },
  {
    name: 'same_reference',
    description:
      'The user wants bank transactions with the same reference as a row or an invoice payment',
    params: invoiceParam,
    schema: aboutInvoice,
  },
  {
    name: 'reconciliation_history',
    description:
      'The user asks which bank matches were confirmed, rejected or reversed, when or by whom',
    params: { ...scopeParam },
    schema: z.object({ scope }).strict(),
  },
  {
    name: 'kpi_match_rate',
    description:
      'The user asks for the match rate, what percentage is reconciled, or how many bank debits are matched or unmatched',
    params: noVendorParams,
    schema: kpiNoVendor,
  },
  {
    name: 'kpi_overdue',
    description: 'The user asks which invoices or how much is overdue',
    params: everyKpiParam,
    schema: kpiAll,
  },
  {
    name: 'kpi_outstanding',
    description:
      'The user asks how much is outstanding, unpaid or owed, overdue or not',
    params: everyKpiParam,
    schema: kpiAll,
  },
  {
    name: 'kpi_top_vendors',
    description: 'The user asks which vendors have the largest invoiced value',
    params: noVendorParams,
    schema: kpiNoVendor,
  },
  {
    name: 'kpi_invoice_totals',
    description:
      'The user asks how many invoices there are or their total value',
    params: everyKpiParam,
    schema: kpiAll,
  },
  {
    name: 'kpi_paid',
    description: 'The user asks how much has been paid in total',
    params: everyKpiParam,
    schema: kpiAll,
  },
  {
    name: 'kpi_pending_reconciliation',
    description:
      'The user asks what amount of money is still pending reconciliation or unmatched',
    params: noVendorParams,
    schema: kpiNoVendor,
  },
  {
    name: 'kpi_expenses_by_vendor',
    description: 'The user asks for expenses or spend by vendor',
    params: everyKpiParam,
    schema: kpiAll,
  },
  {
    name: 'kpi_monthly_invoices',
    description:
      'The user asks for invoice volume or expenses month by month, or their trend',
    params: everyKpiParam,
    schema: kpiAll,
  },
  {
    name: 'kpi_monthly_payments',
    description: 'The user asks for payments month by month, or their trend',
    params: everyKpiParam,
    schema: kpiAll,
  },
  {
    name: 'kpi_compare',
    description:
      'The user wants expenses or payments of two periods compared, such as this month with last month',
    params: {
      period: `the later period, as one of: ${PERIOD_HELP}`,
      compareTo: 'the earlier period, in the same format',
      measure: `what to compare, one of: ${COMPARE_MEASURES.join(', ')}`,
      ...vendorParam,
      ...currencyParam,
      ...scopeParam,
    },
    schema: kpiCompare,
  },
] as const satisfies readonly IntentDefinition[];

export type IntentName = (typeof INTENTS)[number]['name'];

const BY_NAME = new Map<string, IntentDefinition>(
  INTENTS.map((intent) => [intent.name, intent]),
);

export type ParsedIntent = {
  name: IntentName;
  params: Record<string, string>;
};

/** The intent when `name` is offered and `params` fit it; null otherwise. */
export function parseIntent(
  name: string,
  params: Record<string, string>,
): ParsedIntent | null {
  const definition = BY_NAME.get(name);
  const parsed = definition?.schema.safeParse(params);
  return definition && parsed?.success
    ? {
        name: definition.name as IntentName,
        params: parsed.data as Record<string, string>,
      }
    : null;
}

/** True when `name` is an offered intent, whatever its parameters. */
export const isOffered = (name: string): boolean => BY_NAME.has(name);

/** What the language model is told it may choose from. */
export const intentSpecs = () =>
  INTENTS.map(({ name, description, params }) => ({
    name,
    description,
    params,
  }));

/** The few offered as buttons above the input; more would push the input off the screen. */
export const QUICK_QUESTIONS = [
  'How much is outstanding?',
  'What is the total paid amount?',
  'Who are the top vendors?',
  'How many invoices do we have this month?',
  "Compare this month's expenses with last month",
  'What can you do?',
] as const;

/** Every kind of question the assistant answers today; listed in the help card. */
export const SUPPORTED_QUESTIONS = [
  'What is the status of the files?',
  'Download the Excel file',
  'Show invoices',
  'Show all invoices',
  'Which invoices are pending approval?',
  'Show invoices uploaded this month',
  'Why do invoices need review?',
  'Are there any duplicates?',
  'Submit an invoice for approval',
  'Show the bank statement',
  'Which bank transactions are unmatched?',
  'What is the total outgoing payment amount?',
  'Show the reconciliation history',
  'Find the matching invoice for this payment',
  'Unmatch this transaction',
  'What is the match rate?',
  'Which invoices are overdue?',
  'How much is outstanding?',
  'Who are the top vendors?',
  'How many invoices do we have this month?',
  'What is the total paid amount?',
  'What amount is pending reconciliation?',
  'Show total expenses by vendor',
  'What is our monthly invoice volume?',
  'Show monthly payment trends',
  "Compare this month's expenses with last month",
  'Explain the difference between paid and reconciled',
  'How is the match rate calculated?',
  'How is overdue defined?',
  'What can you do?',
] as const;
