/**
 * The five steps of the current run, from upload to reconciliation, derived from the run's own
 * results so a new run starts at the beginning. Pure.
 */
import type { AssistantResults, AssistantRunResult } from "@/types/assistant";
import type { ReconSummary } from "@/types/reconciliation";

export type StepId =
  "upload" | "extraction" | "review" | "payment" | "reconciliation";

export type StepState = "completed" | "progress" | "action" | "pending";

export interface PipelineStep {
  id: StepId;
  title: string;
  description: string;
  state: StepState;
  summary: string;
  /** Work is happening now; the summary says what. */
  working: boolean;
  /** What "View details" asks in the chat; null opens the run's files or offers nothing. */
  question: string | null;
  /** False while the step has nothing to show. */
  hasDetails: boolean;
}

export interface PipelineInput {
  run: AssistantRunResult | null;
  results: AssistantResults | undefined;
  /** The run's bank statement; undefined without one or without access to it. */
  statement: ReconSummary | undefined;
  uploading: boolean;
}

interface Figures {
  done: boolean;
  failed?: boolean;
  working?: boolean;
  summary: string;
  question: string | null;
  hasDetails: boolean;
}

const plural = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? "" : "s"}`;

const REVIEWABLE = ["EXTRACTED", "NEEDS_REVIEW"];
const PAYABLE = ["UNPAID", "PARTIALLY_PAID"];

function figures({
  run,
  results,
  statement,
  uploading,
}: PipelineInput): Record<StepId, Figures> {
  const uploaded = run?.invoiceIds.length ?? 0;
  // Results of files removed from the run can linger until the next read.
  const inRun = new Set(run?.invoiceIds);
  const invoices = (results?.invoices ?? []).filter((i) =>
    inRun.has(i.invoiceId),
  );
  const extracting =
    uploaded > 0 && !(results?.allFinished && invoices.length === uploaded);
  const failed = invoices.filter((i) => i.finished && i.error).length;
  const extracted = invoices.filter((i) => i.finished && !i.error);
  const waiting = extracted.filter((i) =>
    REVIEWABLE.includes(i.displayStatus),
  ).length;
  const approved = extracted.filter((i) => i.displayStatus === "APPROVED");
  const rejected = extracted.filter(
    (i) => i.displayStatus === "REJECTED",
  ).length;
  const unpaid = approved.filter((i) =>
    PAYABLE.includes(i.paymentStatus),
  ).length;
  const reviewed = !extracting && extracted.length > 0 && waiting === 0;
  const toMatch = statement
    ? Math.max(statement.outgoing - statement.byState.MATCHED, 0)
    : null;

  return {
    upload: {
      done: uploaded > 0,
      working: uploading,
      summary: uploading
        ? "Uploading files…"
        : run
          ? `${plural(uploaded, "invoice")} uploaded`
          : "No files yet",
      question: null,
      hasDetails: true,
    },
    extraction: {
      done: !extracting && extracted.length > 0,
      failed: !extracting && failed > 0 && extracted.length === 0,
      working: extracting,
      summary: extracting
        ? `Extracting: ${extracted.length + failed} of ${uploaded} done…`
        : [
            `${extracted.length} extracted`,
            failed ? plural(failed, "error") : "",
          ]
            .filter(Boolean)
            .join(" • "),
      question: failed
        ? "Show failed invoices in this chat"
        : "Show all invoices in this chat",
      hasDetails: uploaded > 0,
    },
    review: {
      done: reviewed,
      summary: [
        `${waiting} waiting for review`,
        rejected ? `${rejected} rejected` : "",
      ]
        .filter(Boolean)
        .join(" • "),
      question: "Show invoices that need review in this chat",
      hasDetails: uploaded > 0,
    },
    payment: {
      done: reviewed && approved.length > 0 && unpaid === 0,
      summary: `${unpaid} awaiting payment`,
      question: "Show unpaid invoices in this chat",
      hasDetails: uploaded > 0,
    },
    reconciliation: {
      done: toMatch === 0 && reviewed && approved.length > 0 && unpaid === 0,
      summary:
        toMatch !== null
          ? `${plural(toMatch, "transaction")} to match`
          : run?.statement.statementId
            ? "Bank statement added"
            : "No bank statement",
      question: "Show my bank statement",
      hasDetails: Boolean(run?.statement.statementId),
    },
  };
}

const STEPS: { id: StepId; title: string; description: string }[] = [
  {
    id: "upload",
    title: "Upload Invoice",
    description: "Upload PDF invoices and a bank statement CSV.",
  },
  {
    id: "extraction",
    title: "Extraction",
    description: "Extract invoice information with AI.",
  },
  {
    id: "review",
    title: "Review & Approval",
    description: "Review extracted details and approve or reject.",
  },
  {
    id: "payment",
    title: "Record Payment",
    description: "Record payments for approved invoices.",
  },
  {
    id: "reconciliation",
    title: "Reconciliation",
    description: "Match bank transactions with invoice payments.",
  },
];

/** The first unfinished step of a run is the one in progress; those after it are pending. */
export function pipelineSteps(input: PipelineInput): PipelineStep[] {
  const byId = figures(input);
  const started = input.run !== null || input.uploading;
  const current = started
    ? STEPS.find((step) => !byId[step.id].done)?.id
    : undefined;
  return STEPS.map((step) => {
    const { done, failed, working = false, ...rest } = byId[step.id];
    const state: StepState = done
      ? "completed"
      : failed
        ? "action"
        : working || step.id === current
          ? "progress"
          : "pending";
    return { ...step, ...rest, state, working };
  });
}
