/**
 * How each confirmation card ended, kept for this tab under the card's one-off token. A card
 * that is shown again (another page and back, a refresh) then says what happened instead of
 * asking again. The server still refuses a repeat whatever is stored here.
 */
import { useSyncExternalStore } from "react";

export type ActionResult =
  { status: "done"; message: string } | { status: "cancelled" };

const PREFIX = "invoiceops.assistant.outcome";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function read(token: string): string | null {
  try {
    return sessionStorage.getItem(`${PREFIX}.${token}`);
  } catch {
    return null;
  }
}

export function saveOutcome(token: string, outcome: ActionResult): void {
  try {
    sessionStorage.setItem(`${PREFIX}.${token}`, JSON.stringify(outcome));
  } catch {
    // Storage may be unavailable; the card still shows the result while it stays on screen.
  }
  listeners.forEach((listener) => listener());
}

export function useOutcome(token: string): ActionResult | null {
  const stored = useSyncExternalStore(subscribe, () => read(token));
  return stored ? (JSON.parse(stored) as ActionResult) : null;
}
