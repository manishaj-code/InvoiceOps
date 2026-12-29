/**
 * Turns a run and its results into the assistant's messages. Pure, so every
 * sentence the user can read here is covered by a test.
 */
import type { Tone } from "@/components/app/status-tones";
import type {
  AssistantInvoice,
  AssistantResults,
  AssistantRunResult,
  MatchClass,
} from "@/types/assistant";
import { hasStatement } from "./run-edit";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  tone: Tone | null;
  text: string;
}

export const MATCH_LABEL: Record<MatchClass, string> = {
  EXACT_MATCH: "Exact match",
  PROBABLE_MATCH: "Probable match",
  PARTIAL_MATCH: "Partial: debit is smaller",
  AMOUNT_MISMATCH: "Amount differs",
  UNMATCHED: "No match found",
  POSSIBLE_DUPLICATE_PAYMENT: "Possible duplicate payment",
};

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export const needsReview = (invoice: AssistantInvoice) =>
  invoice.displayStatus === "NEEDS_REVIEW" ||
  invoice.fields.some((field) => field.reviewRequired) ||
  invoice.lines.some((line) => line.reviewRequired);

/** What the rest of the chat holds, when this is one of several uploads. */
export interface ChatContext {
  /** A statement is part of the chat, whichever upload brought it. */
  hasStatement: boolean;
  /** A later upload brought only the statement, and reports the comparison itself. */
  summarisedBelow?: boolean;
  /** Every invoice of the chat, for the proposal after a statement added alone. */
  results: AssistantResults | undefined;
}

function sentMessages(
  run: AssistantRunResult,
  chat?: ChatContext,
): ChatMessage[] {
  const { statement } = run;
  const sent =
    statement.status === "NOT_PROVIDED"
      ? chat?.hasStatement
        ? ""
        : " without a bank statement"
      : ` with the bank statement ${statement.fileName}`;
  const messages: ChatMessage[] = [
    {
      id: "sent",
      role: "user",
      tone: null,
      text:
        run.invoices.length === 0 && statement.status !== "NOT_PROVIDED"
          ? `Import the bank statement ${statement.fileName}.`
          : `Process ${plural(run.invoices.length, "invoice file")}${sent}.`,
    },
  ];
  run.invoices.forEach((file, index) => {
    if (file.status === "REJECTED") {
      messages.push({
        id: `rejected-${index}`,
        role: "assistant",
        tone: "danger",
        text: `${file.fileName} was not accepted: ${file.error?.message ?? "it could not be stored"}.`,
      });
    }
    // One message per file, however many earlier copies it matches.
    const [warning, ...others] = file.warnings;
    if (warning) {
      const more = others.length ? `, and ${others.length} more` : "";
      messages.push({
        id: `duplicate-${index}`,
        role: "assistant",
        tone: "warning",
        text: `${file.fileName}: ${warning.message}${more}. It was stored again and flagged as a possible duplicate, so compare them before you submit it.`,
      });
    }
  });
  if (statement.status === "IMPORTED") {
    messages.push({
      id: "statement",
      role: "assistant",
      tone: "success",
      text: `Imported the bank statement ${statement.fileName}.`,
    });
  } else if (statement.status === "ALREADY_IMPORTED") {
    messages.push({
      id: "statement",
      role: "assistant",
      tone: "info",
      text: `${statement.fileName} was imported before, so the existing statement is used.`,
    });
  } else if (
    statement.status === "NEEDS_MAPPING" ||
    statement.status === "REJECTED"
  ) {
    messages.push({
      id: "statement",
      role: "assistant",
      tone: "warning",
      text: `${statement.fileName}: ${statement.message}`,
    });
  }
  return messages;
}

function reconciliationSummary(invoices: AssistantInvoice[]): string {
  const count = (...classes: MatchClass[]) =>
    invoices.filter(
      (i) =>
        i.proposal &&
        !i.proposal.confirmed &&
        classes.includes(i.proposal.matchClass),
    ).length;
  const confirmed = invoices.filter((i) => i.proposal?.confirmed).length;
  return (
    `Reconciliation proposal: ${count("EXACT_MATCH")} exact, ${count("PROBABLE_MATCH")} probable, ` +
    `${count("PARTIAL_MATCH", "AMOUNT_MISMATCH")} with a different amount, ` +
    `${count("UNMATCHED")} with no match. ${confirmed ? `${confirmed} already matched and confirmed. ` : ""}` +
    "These are proposals only; nothing was confirmed or paid. " +
    "Confirm them with Handle bank rows, or in Reconciliation."
  );
}

function finishedMessages(
  run: AssistantRunResult,
  results: AssistantResults,
  chat?: ChatContext,
): ChatMessage[] {
  const { invoices, reconciliation } = results;
  const failed = invoices.filter((i) => i.displayStatus === "FAILED").length;
  const review = invoices.filter(
    (i) => i.displayStatus !== "FAILED" && needsReview(i),
  ).length;
  const messages: ChatMessage[] = [
    {
      id: "done",
      role: "assistant",
      tone: failed === invoices.length ? "danger" : "success",
      text:
        `Extraction finished: ${plural(invoices.length - failed, "invoice")} extracted` +
        `${review ? `, ${review} need${review === 1 ? "s" : ""} review` : ""}` +
        `${failed ? `, ${failed} failed` : ""}.`,
    },
  ];
  if (chat?.summarisedBelow && run.statement.status === "NOT_PROVIDED") {
    return messages;
  }
  if (reconciliation.available) {
    messages.push({
      id: "reconciliation",
      role: "assistant",
      tone: "info",
      text: reconciliationSummary(invoices),
    });
  } else if (run.statement.status === "NOT_PROVIDED" && !chat?.hasStatement) {
    messages.push({
      id: "reconciliation",
      role: "assistant",
      tone: "warning",
      text: reconciliation.message ?? run.statement.message,
    });
  } else if (run.statement.status === "NOT_PROVIDED") {
    if (reconciliation.message) {
      messages.push({
        id: "reconciliation",
        role: "assistant",
        tone: "warning",
        text: reconciliation.message,
      });
    }
  } else {
    messages.push({
      id: "reconciliation",
      role: "assistant",
      tone: "warning",
      text:
        "Reconciliation was skipped because the bank statement could not be used. " +
        "Reconcile manually, or import the CSV in Reconciliation.",
    });
  }
  return messages;
}

/** After a statement that came without invoices: what it means for those already here. */
function statementAdded(results: AssistantResults | undefined): ChatMessage {
  const compared = results?.allFinished && results.reconciliation.available;
  return {
    id: "statement-added",
    role: "assistant",
    tone: "info",
    text: compared
      ? reconciliationSummary(results.invoices)
      : "Ask me about its rows. Invoices in this chat are compared with it once they are extracted.",
  };
}

export function buildConversation(
  run: AssistantRunResult,
  results: AssistantResults | undefined,
  resultsFailed: boolean,
  chat?: ChatContext,
): ChatMessage[] {
  const messages = sentMessages(run, chat);
  if (run.invoices.length === 0 && run.invoiceIds.length === 0) {
    if (hasStatement(run)) messages.push(statementAdded(chat?.results));
  } else if (run.invoiceIds.length === 0) {
    messages.push({
      id: "nothing",
      role: "assistant",
      tone: "danger",
      text: "No invoice could be started. Check the files and try again.",
    });
  } else if (resultsFailed) {
    messages.push({
      id: "progress-failed",
      role: "assistant",
      tone: "danger",
      text: "The progress of this run could not be loaded. Try again, or find the invoices in the Invoices list.",
    });
  } else if (!results) {
    messages.push({
      id: "progress",
      role: "assistant",
      tone: "info",
      text: "Starting extraction…",
    });
  } else if (!results.allFinished) {
    const done = results.invoices.filter((i) => i.finished).length;
    messages.push({
      id: "progress",
      role: "assistant",
      tone: "info",
      text: `Extracting invoices: ${done} of ${results.invoices.length} done…`,
    });
  } else {
    messages.push(...finishedMessages(run, results, chat));
  }
  return messages;
}
