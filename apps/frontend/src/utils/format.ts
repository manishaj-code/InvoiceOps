/** Display formatting. Money arrives as a decimal string and is never recomputed here. */
import type { CurrencyAmount } from "@/types/dashboard";

/**
 * `keepDecimals` shows every printed decimal (up to 6), for a unit price such as 0.0045 that
 * the currency's usual two digits would round away.
 */
export function formatMoney(
  amount: string,
  currency: string,
  locale: string,
  keepDecimals = false,
): string {
  const printed = keepDecimals ? (amount.split(".")[1]?.length ?? 0) : 0;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    ...(printed > 0 && {
      maximumFractionDigits: Math.min(6, Math.max(2, printed)),
    }),
  }).format(
    // Intl accepts decimal strings exactly; no float conversion happens.
    amount as `${number}`,
  );
}

/**
 * An amount that may have no currency. Without one the digits are grouped and it says so;
 * a currency is never guessed.
 */
export function formatAmount(amount: string, currency: string | null, locale: string): string {
  if (currency) return formatMoney(amount, currency, locale);
  const grouped = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(amount as `${number}`);
  return `${grouped} (no currency)`;
}

/** One entry per currency; currencies are never added together. */
export function formatAmounts(
  amounts: CurrencyAmount[],
  locale: string,
): string[] {
  return amounts.map(({ amount, currency }) =>
    formatMoney(amount, currency, locale),
  );
}

/** "2026-11" → "Nov 2026". */
export function formatMonth(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}

/** "NEEDS_REVIEW" → "Needs review". */
export function enumLabel(value: string): string {
  const text = value.toLowerCase().replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "2026-11-05" as a calendar date, unaffected by the viewer's time zone. */
export function formatDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** How long ago a timestamp was, in whole units: "just now", "5 h", "3 days". */
export function formatElapsed(
  timestamp: string,
  now: number = Date.now(),
): string {
  const elapsed = Math.max(0, now - new Date(timestamp).getTime());
  if (elapsed < HOUR_MS)
    return elapsed < MINUTE_MS
      ? "just now"
      : `${Math.floor(elapsed / MINUTE_MS)} min`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)} h`;
  const days = Math.floor(elapsed / DAY_MS);
  return days === 1 ? "1 day" : `${days} days`;
}

/** An ISO-8601 timestamp in the viewer's time zone. */
export function formatDateTime(timestamp: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp));
}
