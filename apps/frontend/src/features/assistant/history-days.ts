/** Groups chat history by calendar day in the viewer's time zone. Pure, so it is tested. */
import type { HistoryEntry } from "@/types/assistant-chat";
import type { Turn } from "./turns";

export interface HistoryDay {
  /** Local date, YYYY-MM-DD. */
  key: string;
  /** "Today", "Yesterday" or the date. */
  label: string;
  entries: HistoryEntry[];
}

const pad = (value: number): string => String(value).padStart(2, "0");
export const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Entries arrive newest first and stay in that order, so are the days. */
export function groupByDay(
  entries: readonly HistoryEntry[],
  locale: string,
  now: Date = new Date(),
): HistoryDay[] {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const today = dayKey(now);
  const before = dayKey(yesterday);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "full" });

  const days: HistoryDay[] = [];
  for (const entry of entries) {
    const when = new Date(entry.createdAt);
    const key = dayKey(when);
    const last = days[days.length - 1];
    if (last?.key === key) {
      last.entries.push(entry);
      continue;
    }
    days.push({
      key,
      label:
        key === today
          ? "Today"
          : key === before
            ? "Yesterday"
            : date.format(when),
      entries: [entry],
    });
  }
  return days;
}

/** The id of the turn that shows a saved question, so the chat can scroll to it. */
export const questionTurnId = (entryId: string): string => `h-${entryId}-q`;

/** A day as a conversation: each question and its answer, oldest first. */
export function turnsOfDay(day: HistoryDay): Turn[] {
  return [...day.entries].reverse().flatMap((entry): Turn[] => [
    { id: questionTurnId(entry.id), role: "user", text: entry.question },
    {
      id: `h-${entry.id}-a`,
      role: "assistant",
      cards: entry.cards,
      reader: entry.interpreter,
    },
  ]);
}
