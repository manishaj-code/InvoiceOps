/**
 * Keeps the chat for this tab, so a refresh does not lose it. It lives in this browser tab only
 * and is stored per organization and user, like the run. Clearing the chat removes it here and
 * never touches an invoice, a payment or an audit record.
 */
import { isRun, type RunOwner } from "./run-storage";
import { trimTurns, type Turn } from "./turns";

const PREFIX = "invoiceops.assistant.chat";
const keyFor = (owner: RunOwner): string =>
  `${PREFIX}.${owner.organizationId}.${owner.userId}`;

const isTurn = (value: unknown): value is Turn => {
  const turn = value as Partial<Turn> | null;
  if (typeof turn !== "object" || turn === null || typeof turn.id !== "string")
    return false;
  if (turn.role === "user") return typeof turn.text === "string";
  if (turn.role === "upload") return isRun(turn.batch);
  return (
    turn.role === "assistant" &&
    Array.isArray(turn.cards) &&
    turn.cards.every(
      (card) =>
        typeof card === "object" &&
        card !== null &&
        typeof card.type === "string" &&
        // A figure saved before it listed its records cannot be drawn any more.
        (card.type !== "kpi" || Array.isArray(card.records)),
    )
  );
};

export function loadTurns(owner: RunOwner): Turn[] {
  try {
    const stored = JSON.parse(
      sessionStorage.getItem(keyFor(owner)) ?? "[]",
    ) as unknown;
    return Array.isArray(stored) && stored.every(isTurn)
      ? trimTurns(stored)
      : [];
  } catch {
    return [];
  }
}

export function saveTurns(owner: RunOwner, turns: Turn[]): void {
  try {
    if (turns.length > 0)
      sessionStorage.setItem(keyFor(owner), JSON.stringify(trimTurns(turns)));
    else sessionStorage.removeItem(keyFor(owner));
  } catch {
    // Storage may be unavailable; the chat still works for this page view.
  }
}
