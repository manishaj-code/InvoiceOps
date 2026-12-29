export const BACKOFF_BASE_MS = 5_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

/** Delay after the n-th failed try (1-based): 5 s, 10 s, 20 s … capped. */
export function backoffMs(
  attempt: number,
  baseMs = BACKOFF_BASE_MS,
  maxMs = BACKOFF_MAX_MS,
): number {
  return Math.min(baseMs * 2 ** Math.max(0, attempt - 1), maxMs);
}

const POLL_MIN_MS = 2_000;
const POLL_MAX_MS = 30_000;
const POLL_JITTER = 0.2;

/** Waiting as long as has already passed doubles the interval: 2s up to 30s. */
export function pollDelayMs(
  elapsedMs: number,
  random: () => number = Math.random,
): number {
  const base = Math.min(Math.max(elapsedMs, POLL_MIN_MS), POLL_MAX_MS);
  return Math.round(base * (1 - POLL_JITTER + 2 * POLL_JITTER * random()));
}
