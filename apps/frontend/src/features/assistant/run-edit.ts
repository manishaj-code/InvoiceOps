/**
 * Taking a file out of the chat. This only changes what this tab sends and shows: the invoice or
 * the bank statement stays in InvoiceOps and nothing is deleted.
 */
import type { AssistantRunResult } from "@/types/assistant";

/** The sentence the server uses when no statement is part of a run. */
export const STATEMENT_MISSING_MESSAGE =
  "Bank statement file missing, so you need to do reconciliation manually at your end.";

/** True when this statement was imported and can be reconciled against. */
export const hasStatement = (
  run: AssistantRunResult | null,
): boolean => Boolean(run?.statement.statementId);

/** The run with a later upload added. A usable statement is never replaced by a failed one. */
export function mergeRuns(
  current: AssistantRunResult | null,
  added: AssistantRunResult,
): AssistantRunResult {
  if (!current) return added;
  const replaces =
    hasStatement(added) ||
    (!hasStatement(current) && added.statement.status !== "NOT_PROVIDED");
  return {
    invoices: [...current.invoices, ...added.invoices],
    invoiceIds: [...new Set([...current.invoiceIds, ...added.invoiceIds])],
    statement: replaces ? added.statement : current.statement,
  };
}

/** One upload as the chat has it now: files and a statement taken out since are left out. */
export function stillInChat(
  batch: AssistantRunResult,
  run: AssistantRunResult,
): AssistantRunResult {
  const kept = new Set(run.invoiceIds);
  const gone =
    batch.statement.statementId !== null &&
    batch.statement.statementId !== run.statement.statementId;
  return {
    invoices: batch.invoices.filter(
      (file) => file.invoiceId === null || kept.has(file.invoiceId),
    ),
    invoiceIds: batch.invoiceIds.filter((id) => kept.has(id)),
    statement: gone ? withoutStatement(batch).statement : batch.statement,
  };
}

/** What no upload turn shows any more (a cleared or trimmed chat); null when nothing is left. */
export function notShownBy(
  run: AssistantRunResult,
  batches: AssistantRunResult[],
): AssistantRunResult | null {
  const shownIds = new Set(batches.flatMap((batch) => batch.invoiceIds));
  const shownStatement = batches.some(
    (batch) => batch.statement.status !== "NOT_PROVIDED",
  );
  const invoiceIds = run.invoiceIds.filter((id) => !shownIds.has(id));
  const invoices = run.invoices.filter((file) =>
    file.invoiceId
      ? !shownIds.has(file.invoiceId)
      : batches.length === 0,
  );
  const statement = shownStatement
    ? withoutStatement(run).statement
    : run.statement;
  const empty =
    invoices.length === 0 &&
    invoiceIds.length === 0 &&
    (shownStatement || (batches.length > 0 && !hasStatement(run)));
  return empty ? null : { invoices, invoiceIds, statement };
}

/** The run without this invoice; null when nothing is left to show. */
export function withoutInvoice(
  run: AssistantRunResult,
  invoiceId: string,
): AssistantRunResult | null {
  const next: AssistantRunResult = {
    ...run,
    invoices: run.invoices.filter((file) => file.invoiceId !== invoiceId),
    invoiceIds: run.invoiceIds.filter((id) => id !== invoiceId),
  };
  return next.invoices.length > 0 || next.statement.status !== "NOT_PROVIDED"
    ? next
    : null;
}

/** The run as if no statement had been added. */
export function withoutStatement(run: AssistantRunResult): AssistantRunResult {
  return {
    ...run,
    statement: {
      status: "NOT_PROVIDED",
      statementId: null,
      message: STATEMENT_MISSING_MESSAGE,
    },
  };
}
