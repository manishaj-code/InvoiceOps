import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "@/types/assistant-chat";
import { groupByDay, turnsOfDay } from "./history-days";

const entry = (id: string, createdAt: Date): HistoryEntry => ({
  id,
  question: `Question ${id}`,
  cards: [],
  interpreter: "rules",
  createdAt: createdAt.toISOString(),
});

// Built from local parts, so the test does not depend on the machine's time zone.
const local = (month: number, day: number, hour: number) =>
  new Date(2026, month - 1, day, hour, 30);

describe("groupByDay", () => {
  const now = local(12, 24, 15);

  it("names today and yesterday and dates the rest", () => {
    const days = groupByDay(
      [
        entry("1", local(12, 24, 14)),
        entry("2", local(12, 23, 9)),
        entry("3", local(12, 20, 9)),
      ],
      "en-US",
      now,
    );
    expect(days.map((day) => day.label)).toEqual([
      "Today",
      "Yesterday",
      "Sunday, December 20, 2026",
    ]);
  });

  it("keeps entries of one day together, in the order given", () => {
    const days = groupByDay(
      [
        entry("1", local(12, 24, 14)),
        entry("2", local(12, 24, 9)),
        entry("3", local(12, 23, 23)),
      ],
      "en-US",
      now,
    );
    expect(days).toHaveLength(2);
    expect(days[0].entries.map((e) => e.id)).toEqual(["1", "2"]);
    expect(days[1].entries.map((e) => e.id)).toEqual(["3"]);
  });

  it("handles the turn of a month and of a year", () => {
    const days = groupByDay(
      [entry("1", local(1, 1, 8)), entry("2", new Date(2025, 11, 31, 20))],
      "en-US",
      new Date(2026, 0, 1, 12),
    );
    expect(days.map((day) => day.label.split(",")[0])).toEqual([
      "Today",
      "Yesterday",
    ]);
  });

  it("returns nothing for no entries", () => {
    expect(groupByDay([], "en-US", now)).toEqual([]);
  });
});

describe("turnsOfDay", () => {
  it("turns a day into question and answer turns, oldest first", () => {
    const [day] = groupByDay(
      [entry("2", local(12, 24, 14)), entry("1", local(12, 24, 9))],
      "en-US",
      local(12, 24, 15),
    );
    const turns = turnsOfDay(day);
    expect(turns.map((turn) => turn.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(turns[0]).toMatchObject({ text: "Question 1" });
    expect(turns[2]).toMatchObject({ text: "Question 2" });
    expect(new Set(turns.map((turn) => turn.id)).size).toBe(4);
  });
});
