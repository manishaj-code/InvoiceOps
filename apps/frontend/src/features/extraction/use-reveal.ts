import { useEffect, useRef } from "react";

/** Scrolls an element into view each time `key` becomes a new non-null value. */
export function useReveal<T extends HTMLElement>(
  key: string | null | undefined,
) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (key)
      ref.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [key]);
  return ref;
}
