import type { KpiQuery } from '../../kpi/kpi.types';
import type { ParsedIntent } from '../intents';
import type { InvoiceSearchQuery } from '../../search/search.types';
import type { BankSearchQuery } from '../../bank/bank.types';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface InterpretInput {
  message: string;
  /** The last few turns, oldest first. */
  history: ChatTurn[];
  /** Short labels of what is in scope ("2 invoices in this upload"). Never document text. */
  entities: string[];
  /** The figure answered last, so a follow-up can build on it. */
  previous?: KpiQuery;
  /** The invoice search answered last, for "next page" and "only the approved ones". */
  previousSearch?: InvoiceSearchQuery;
  /** The bank row search answered last, for "next page" and "only incoming". */
  previousBankSearch?: BankSearchQuery;
}

/** What a question turned out to mean. */
export type Reading =
  | { kind: 'intent'; intent: ParsedIntent }
  | { kind: 'clarify'; question: string; choices: string[] }
  | { kind: 'unsupported' };

export interface Interpreted {
  reading: Reading;
  interpreter: {
    kind: 'rules' | 'bedrock' | 'groq';
    /** Set when the language model could not be used and the rules answered instead. */
    notice: string | null;
  };
}
