import { useCallback, useSyncExternalStore } from 'react';

/**
 * Whether the window matches a CSS media query, for layouts that need different
 * components rather than different styles. Where the browser cannot say (tests),
 * the answer is yes, so the desktop layout is the default.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener('change', changed);
      return () => list?.removeEventListener('change', changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(query).matches ?? true);
}
