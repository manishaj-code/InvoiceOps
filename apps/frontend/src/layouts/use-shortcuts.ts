import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import type { Capability } from "@/types/auth";
import { goShortcuts, isTypingTarget } from "./shortcuts";

/** How long the letter after "g" is waited for. */
const SEQUENCE_MS = 1200;

/**
 * Global keys: "g" then a letter opens a page, "?" opens the shortcut list.
 * Ignored while typing in a field, while a dialog is open, and with Ctrl/Alt/Meta held.
 */
export function useGlobalShortcuts(
  capabilities: readonly Capability[],
  onHelp: () => void,
) {
  const navigate = useNavigate();
  const pendingUntil = useRef(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented
      )
        return;
      if (
        isTypingTarget(event.target) ||
        document.querySelector('[role="dialog"]')
      )
        return;
      if (event.key === "?") {
        event.preventDefault();
        onHelp();
        return;
      }
      const now = Date.now();
      if (event.key === "g") {
        pendingUntil.current = now + SEQUENCE_MS;
        return;
      }
      if (now > pendingUntil.current) return;
      pendingUntil.current = 0;
      const match = goShortcuts(capabilities).find(
        (shortcut) => shortcut.key === event.key,
      );
      if (match) {
        event.preventDefault();
        void navigate(match.to);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [capabilities, navigate, onHelp]);
}
