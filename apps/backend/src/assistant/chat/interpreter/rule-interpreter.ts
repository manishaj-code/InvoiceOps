// Reads a question without any model: fixed patterns over the offered intents. It is the
// interpreter in AWS_LIVE=no (and demo) mode, and the fallback when Bedrock is unavailable.
// It only recognises the phrasings below; anything else is "unsupported", never guessed.
import { readKpi } from '../../kpi/kpi-rules';
import type { KpiQuery } from '../../kpi/kpi.types';
import type { Term } from '../intents';
import { readOneInvoice } from '../../search/references';
import type { Reading } from './types';

const TERM_PATTERNS: [Term, RegExp][] = [
  ['paid_vs_reconciled', /\bpaid\b.*\breconcil|\breconcil\w*\b.*\bpaid\b/],
  ['match_rate', /\bmatch(ing)? rate\b/],
  ['overdue', /\boverdue\b/],
  ['propose_vs_confirm', /\bpropos\w*\b.*\bconfirm|\bconfirm\w*\b.*\bpropos/],
];

/** Words that turn a mention of a term into a request to explain it. */
const EXPLAIN_WORDS =
  /\b(explain|what is|what s|what does|define|definition|meaning|mean|difference|how is|how are|how do you calculate|calculated)\b/;

/** For a figure, "what is X" asks for the number; only these ask for its definition. */
const DEFINE_WORDS =
  /\b(explain|define|defined|definition|meaning|mean|what does|how is|how are|how do you calculate|calculated)\b/;
const FIGURE_TERMS: Term[] = ['match_rate', 'overdue'];

const DOWNLOAD = /\b(download|export|excel|xlsx|spreadsheet)\b/;
const SUBJECT = '(files?|invoices?|uploads?|uploaded|extraction|documents?)';
const STATUS = new RegExp(
  `\\b(status|progress)\\b.*\\b${SUBJECT}\\b|\\b${SUBJECT}\\b.*\\b(status|progress|ready|done|finished|processed|processing)\\b|\\bhow (is|are) .*\\b(going|doing)\\b`,
);
const HELP =
  /\b(help|what can you|what can i|what do you do|supported|examples?|suggestions?)\b/;

export const TERM_CHOICES: { term: Term; question: string }[] = [
  {
    term: 'paid_vs_reconciled',
    question: 'Explain the difference between paid and reconciled',
  },
  { term: 'match_rate', question: 'How is the match rate calculated?' },
  { term: 'overdue', question: 'How is overdue defined?' },
  {
    term: 'propose_vs_confirm',
    question: 'What is the difference between proposed and confirmed?',
  },
];

const normalise = (message: string): string =>
  message
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// "why does X need review", "what is wrong with X", "why can't I approve X".
const REVIEW =
  /\b(why|reason|wrong)\b.*\b(review|approve|approved|submit|submitted|flagged|blocked|invoices?|it)\b|\bneeds? (a )?(review|checking|attention)\b/;
const DUPLICATE = /\bduplicates?\b/;
// Asking for an action only ever leads to a confirmation card or a list to pick from.
const SUBMIT = /\bsubmit\b/;
const APPROVE = /\bapprove\b/;
const INVOICES = /\b(show|list|see|view|open)\b.*\binvoices?\b/;
// The statement and its rows; matching and payments start from their cards.
const RECONCILIATION =
  /\b(reconcil\w*|bank (statement|rows?|transactions?|debits?)|(record|allocate) (a |the )?payments?(?! of)|(confirm|reject) (a |the |this )?match(es)?)\b/;
/** A file name, or a word with a digit in it: what people call an invoice by. */
function invoiceReference(message: string): string | undefined {
  const words = message
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
  return words.find(
    (word) => /\.(pdf|png|jpe?g)$/i.test(word) || /\d/.test(word),
  );
}

const about = (
  name:
    | 'show_invoices'
    | 'explain_review'
    | 'show_duplicates'
    | 'submit_invoice'
    | 'approve_invoice',
  message: string,
): Reading => {
  const invoice = invoiceReference(message)?.slice(0, 100);
  return {
    kind: 'intent',
    intent: { name, params: invoice ? { invoice } : {} },
  };
};

export function readWithRules(message: string, previous?: KpiQuery): Reading {
  const text = normalise(message);

  if (DOWNLOAD.test(text)) {
    return { kind: 'intent', intent: { name: 'download_excel', params: {} } };
  }
  const explains = EXPLAIN_WORDS.test(text);
  // A named term wins: "what is the match rate" is a definition, not a status question.
  const term = explains
    ? TERM_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0]
    : undefined;
  if (term && (!FIGURE_TERMS.includes(term) || DEFINE_WORDS.test(text))) {
    return {
      kind: 'intent',
      intent: { name: 'explain_term', params: { term } },
    };
  }
  if (REVIEW.test(text)) return about('explain_review', message);
  if (DUPLICATE.test(text)) return about('show_duplicates', message);
  if (SUBMIT.test(text)) return about('submit_invoice', message);
  if (APPROVE.test(text)) return about('approve_invoice', message);
  const one = readOneInvoice(message);
  if (one) return one;
  const figure = readKpi(message, previous);
  if (figure) return figure;
  if (RECONCILIATION.test(text)) {
    return {
      kind: 'intent',
      intent: { name: 'show_reconciliation', params: {} },
    };
  }
  if (INVOICES.test(text)) {
    return about('show_invoices', message);
  }
  if (STATUS.test(text)) {
    return {
      kind: 'intent',
      intent: { name: 'show_upload_status', params: {} },
    };
  }
  // "What is the weather" is not a request to explain a term: only a definition request is.
  if (DEFINE_WORDS.test(text)) {
    return {
      kind: 'clarify',
      question: 'Which term should I explain?',
      choices: TERM_CHOICES.map((choice) => choice.question),
    };
  }
  if (HELP.test(text)) {
    return { kind: 'intent', intent: { name: 'show_help', params: {} } };
  }
  return { kind: 'unsupported' };
}
