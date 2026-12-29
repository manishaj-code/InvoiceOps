import { useCallback, useState } from 'react';

/** A string preference kept in localStorage; storage being unavailable only loses persistence. */
export function useLocalStorage(key: string, fallback: string): [string, (value: string) => void] {
  const [value, setValue] = useState(() => {
    try {
      return window.localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  });
  const update = useCallback(
    (next: string) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Private mode or a full quota: the choice still applies for this visit.
      }
    },
    [key],
  );
  return [value, update];
}
