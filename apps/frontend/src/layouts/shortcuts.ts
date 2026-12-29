import type { Capability } from "@/types/auth";
import { allowedItems, NAV_GROUPS } from "./nav-items";

/** Press g, then the letter, to open a page. Letters are fixed so they can be listed in the help. */
const GO_KEYS: Readonly<Record<string, string>> = {
  "/": "d",
  "/today": "t",
  "/invoices": "i",
  "/reviews": "r",
  "/vendors": "v",
  "/payments": "p",
  "/reconciliation": "c",
  "/reports": "e",
  "/settings/users": "u",
  "/settings/organization": "o",
};

/** The letter pressed after g to reach a page, when it has one. */
export function goKeyFor(path: string): string | undefined {
  return GO_KEYS[path];
}

export interface GoShortcut {
  key: string;
  to: string;
  label: string;
}

/** The go-to shortcuts this user may use (same capability rules as the sidebar). */
export function goShortcuts(capabilities: readonly Capability[]): GoShortcut[] {
  return NAV_GROUPS.flatMap((group) =>
    allowedItems(group, capabilities),
  ).flatMap((item) => {
    const key = GO_KEYS[item.to];
    return key ? [{ key, to: item.to, label: item.label }] : [];
  });
}

/** True when the key press belongs to a form field or an open dialog, not to the page. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
