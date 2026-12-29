/**
 * Keeps the last run for this tab, so a refresh does not lose the conversation.
 *
 * A run holds invoice details, so it is stored per organization and user. Someone who signs in
 * on the same tab, from this or another organization, never sees a run that is not theirs.
 */
import type { AssistantRunResult } from "@/types/assistant";

const PREFIX = "invoiceops.assistant.run";

/** Who a stored run belongs to. */
export interface RunOwner {
  organizationId: string;
  userId: string;
}

const keyFor = (owner: RunOwner): string =>
  `${PREFIX}.${owner.organizationId}.${owner.userId}`;

export const isRun = (value: unknown): value is AssistantRunResult => {
  const run = value as Partial<AssistantRunResult> | null;
  return (
    typeof run === "object" &&
    run !== null &&
    Array.isArray(run.invoices) &&
    Array.isArray(run.invoiceIds) &&
    run.invoiceIds.every((id) => typeof id === "string") &&
    typeof run.statement === "object" &&
    run.statement !== null &&
    typeof run.statement.status === "string"
  );
};

export function loadRun(owner: RunOwner): AssistantRunResult | null {
  try {
    sessionStorage.removeItem(PREFIX); // an earlier version stored one run for everybody
    const stored = JSON.parse(
      sessionStorage.getItem(keyFor(owner)) ?? "null",
    ) as unknown;
    return isRun(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function saveRun(owner: RunOwner, run: AssistantRunResult | null): void {
  try {
    if (run) sessionStorage.setItem(keyFor(owner), JSON.stringify(run));
    else sessionStorage.removeItem(keyFor(owner));
  } catch {
    // Storage may be unavailable; the run still works for this page view.
  }
}
