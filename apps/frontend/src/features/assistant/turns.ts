/**
 * The conversation as the browser keeps it: what the user typed and the cards the assistant
 * answered with. Pure helpers, so what is sent back to the server is covered by tests.
 */
import type { AssistantRunResult } from "@/types/assistant";
import type {
  BankSearchQuery,
  ChatCard,
  ChatTurnPayload,
  InvoiceSearchQuery,
  KpiCard,
  Reader,
} from "@/types/assistant-chat";

/** The card a button was on, when it need not be the latest one. */
export interface AskedFrom {
  search?: InvoiceSearchQuery;
  bankSearch?: BankSearchQuery;
  /** The bank row the button belongs to. */
  transactionId?: string;
  /** The invoice the button belongs to. */
  invoiceId?: string;
}

/** A question that failed for a passing reason, kept so it can be asked again. */
export interface FailedQuestion {
  question: string;
  from: AskedFrom;
}

export type Turn =
  | { id: string; role: "user"; text: string }
  /** Files added to the chat. Progress and results are read live, not stored. */
  | { id: string; role: "upload"; batch: AssistantRunResult }
  | {
      id: string;
      role: "assistant";
      cards: ChatCard[];
      reader: Reader | null;
      retry?: FailedQuestion;
    };

/** Turns kept in the tab. Older ones are dropped, never sent. */
export const MAX_TURNS = 40;
/** Turns sent with a question so a follow-up can be understood (the API accepts this many). */
export const HISTORY_TURNS = 6;
/** The API refuses longer text. */
export const MAX_TURN_CHARS = 500;

/** One line that stands for a card when it is sent back as history. */
export function cardSummary(card: ChatCard): string {
  switch (card.type) {
    case "kpi":
      return `Showed ${card.title.toLowerCase()} for ${card.periodLabel}`;
    case "invoices":
      return `${card.title}: ${card.invoices
        .map((invoice) => invoice.invoiceNumber ?? "an unnumbered invoice")
        .join(", ")}`;
    case "invoice_detail":
      return card.answer;
    case "duplicates":
      return `Compared possible duplicates of ${card.comparisons
        .map(({ subject }) => subject.invoiceNumber ?? "an unnumbered invoice")
        .join(", ")}`;
    case "confirmation":
      return `Asked to confirm: ${card.action} invoice ${card.invoiceNumber ?? "without a number"}`;
    case "statement":
      return `Summary of the bank statement ${card.fileName}`;
    case "transactions":
      return `Listed ${card.transactions.length} bank rows to handle`;
    case "recon_confirmation":
      return `Asked to confirm: ${card.title.toLowerCase()}`;
    case "bank_search":
      return `${card.title}. ${card.filters.map((f) => `${f.label}: ${f.value}`).join(", ")}`;
    case "comparison":
      return `Compared the bank row of ${card.transaction.date} with ${card.candidates
        .map((c) => c.invoiceNumber ?? "an unnumbered invoice")
        .join(", ")}`;
    case "recon_history":
      return `Showed the history of ${card.total} bank match decisions`;
    case "text":
      return card.text;
    case "help":
      return card.title;
    case "definition":
      return `${card.title}: ${card.definition}`;
    case "upload_status":
      return `Status of ${card.invoices.length} uploaded invoice file${card.invoices.length === 1 ? "" : "s"}`;
    case "download":
      return card.message;
    case "clarification":
      return card.question;
  }
}

const clip = (text: string) =>
  text.length > MAX_TURN_CHARS ? `${text.slice(0, MAX_TURN_CHARS - 1)}…` : text;

/** The last few turns, oldest first, as the API takes them. */
export function historyOf(
  turns: Turn[],
  limit = HISTORY_TURNS,
): ChatTurnPayload[] {
  return turns.slice(-limit).map((turn) => {
    if (turn.role === "assistant") {
      return {
        role: "assistant",
        text: clip(turn.cards.map(cardSummary).join(" ")),
      };
    }
    return {
      role: "user",
      text: clip(turn.role === "user" ? turn.text : uploadSummary(turn.batch)),
    };
  });
}

function uploadSummary({ invoices, statement }: AssistantRunResult): string {
  const names = invoices.map((file) => file.fileName);
  if (statement.status !== "NOT_PROVIDED") names.push(statement.fileName);
  return `Uploaded ${names.join(", ")}`;
}

/** The most recent value `pick` finds on a card, newest turn first. */
function latest<T>(
  turns: Turn[],
  pick: (card: ChatCard) => T | undefined,
  pickUpload?: (batch: AssistantRunResult) => T | undefined,
): T | undefined {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (turn.role === "upload") {
      const found = pickUpload?.(turn.batch);
      if (found !== undefined) return found;
    }
    if (turn.role !== "assistant") continue;
    for (const card of turn.cards) {
      const found = pick(card);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

interface Query {
  kpi?: KpiCard;
  search?: InvoiceSearchQuery;
  bankSearch?: BankSearchQuery;
}

/**
 * What a follow-up builds on: the last figure, invoice search or bank row search, whichever
 * came later. Never more than one, so "and last month?" has one meaning.
 */
export function lastQuery(turns: Turn[]): Query {
  return (
    latest<Query>(turns, (card) => {
      if (card.type === "kpi") return { kpi: card };
      if (card.type === "bank_search") return { bankSearch: card.query };
      return card.type === "invoices" && card.search
        ? { search: card.search.query }
        : undefined;
    }) ?? {}
  );
}

/** The API takes at most this many invoices as "the ones just shown". */
export const MAX_SELECTED = 10;

function invoicesNamed(card: ChatCard): string[] | undefined {
  switch (card.type) {
    case "invoices":
      return card.invoices.map((invoice) => invoice.invoiceId);
    case "duplicates":
      return card.comparisons.map(({ subject }) => subject.invoiceId);
    case "confirmation":
      return [card.invoiceId];
    case "invoice_detail":
      return [card.invoice.invoiceId];
    case "comparison":
      return card.candidates.map((candidate) => candidate.invoiceId);
    case "upload_status":
      return card.invoices.map((invoice) => invoice.invoiceId);
    case "kpi":
      return card.records.flatMap((record) =>
        record.kind === "transaction" ? [] : (record.invoiceId ?? []),
      );
    default:
      return undefined;
  }
}

/** The invoices the last answer named: what "it" or "this invoice" can mean. */
export function lastInvoiceIds(turns: Turn[]): string[] {
  const ids = latest(
    turns,
    (card) => {
      const named = invoicesNamed(card);
      return named?.length ? named : undefined;
    },
    (batch) => (batch.invoiceIds.length ? batch.invoiceIds : undefined),
  );
  return [...new Set(ids)].slice(0, MAX_SELECTED);
}

function transactionsNamed(card: ChatCard): string[] | undefined {
  switch (card.type) {
    case "bank_search":
      return card.rows.map((row) => row.transactionId);
    case "transactions":
      return card.transactions.map((row) => row.transactionId);
    case "recon_confirmation":
      return card.transactionId ? [card.transactionId] : undefined;
    case "comparison":
      return [card.transaction.transactionId];
    case "kpi":
      return card.records.flatMap((record) =>
        record.kind === "transaction" ? [record.id] : [],
      );
    default:
      return undefined;
  }
}

/**
 * The bank rows "that payment" can mean. None once a later answer was about invoices only:
 * the words then point at that invoice's payment.
 */
export function lastTransactionIds(turns: Turn[]): string[] {
  const ids = latest(
    turns,
    (card) => {
      const rows = transactionsNamed(card);
      if (rows?.length) return rows;
      return invoicesNamed(card)?.length ? [] : undefined;
    },
    (batch) => (batch.invoiceIds.length ? [] : undefined),
  );
  return [...new Set(ids)].slice(0, MAX_SELECTED);
}

export const trimTurns = (turns: Turn[]): Turn[] => turns.slice(-MAX_TURNS);
