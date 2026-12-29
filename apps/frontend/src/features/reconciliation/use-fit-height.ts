import { useCallback, useEffect, useState } from 'react';

const GAP = 16;
/** Below this the panel is useless, so it overflows and the page scrolls instead. */
const MINIMUM = 320;

/**
 * The height left between an element's top and the bottom of the window, so a
 * bar pinned to its bottom is on screen however far the page is scrolled.
 */
export function useFitHeight(): [(node: HTMLElement | null) => void, number | undefined] {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [height, setHeight] = useState<number>();

  useEffect(() => {
    if (!element) return;
    const fit = () => {
      const room = window.innerHeight - element.getBoundingClientRect().top - GAP;
      setHeight(Math.max(MINIMUM, Math.floor(room)));
    };
    fit();
    window.addEventListener('scroll', fit, { passive: true });
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
    };
  }, [element]);

  const attach = useCallback((node: HTMLElement | null) => setElement(node), []);
  return [attach, height];
}
