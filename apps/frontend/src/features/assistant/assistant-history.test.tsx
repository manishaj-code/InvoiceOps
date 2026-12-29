/** The chat history: earlier questions by day, shown on request, and asked again. */
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type { HistoryEntry, HistoryPage } from "@/types/assistant-chat";

const entry = (
  id: string,
  question: string,
  createdAt: Date,
): HistoryEntry => ({
  id,
  question,
  cards: [
    {
      type: "text",
      tone: "info",
      text: `Answer to ${question}`,
    },
  ],
  interpreter: "rules",
  createdAt: createdAt.toISOString(),
});

let page: HistoryPage;
let failing = false;
let deleteFails = false;
let deleteCalls = 0;
let asked: string[] = [];

function open() {
  stubApi({
    "/assistant/limits": () =>
      json(200, {
        data: { maxInvoices: 5, maxInvoiceMb: 10, maxStatementMb: 5 },
      }),
    "/assistant/suggestions": () =>
      json(200, { data: { questions: [], interpreter: "rules" } }),
    "/assistant/history": (init) => {
      if (init?.method === "DELETE") {
        deleteCalls += 1;
        return deleteFails
          ? json(500, { error: { code: "X", message: "down" } })
          : json(200, { data: { deleted: 1 } });
      }
      return failing
        ? json(500, { error: { code: "X", message: "down" } })
        : json(200, { data: page });
    },
    "/assistant/chat": (init) => {
      asked.push(
        (JSON.parse(init?.body as string) as { message: string }).message,
      );
      return json(200, {
        data: {
          cards: [],
          intent: null,
          interpreter: { kind: "rules", notice: null },
        },
      });
    },
  });
  renderApp("/assistant", ["invoice.upload", "invoice.view"]);
}

const openHistory = async () =>
  fireEvent.click(await screen.findByRole("button", { name: /History/ }));

beforeEach(() => {
  failing = false;
  deleteFails = false;
  deleteCalls = 0;
  asked = [];
  page = { entries: [], nextBefore: null };
});
afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  cleanup();
  sessionStorage.clear();
  resetApp();
  vi.unstubAllGlobals();
});

describe("assistant chat history", () => {
  it("lists earlier questions under Today and Yesterday", async () => {
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    page = {
      entries: [
        entry("1", "How much is outstanding?", now),
        entry("2", "Who are the top vendors?", yesterday),
      ],
      nextBefore: null,
    };
    open();
    await openHistory();
    const today = await screen.findByRole("region", { name: "Today" });
    expect(within(today).getByText("How much is outstanding?")).toBeTruthy();
    const before = screen.getByRole("region", { name: "Yesterday" });
    expect(within(before).getByText("Who are the top vendors?")).toBeTruthy();
  });

  it("opens a day as the conversation, answers shown as cards", async () => {
    const now = new Date();
    page = {
      entries: [
        entry("2", "Who are the top vendors?", now),
        entry(
          "1",
          "How much is outstanding?",
          new Date(now.getTime() - 60_000),
        ),
      ],
      nextBefore: null,
    };
    open();
    await openHistory();
    fireEvent.click(
      await screen.findByRole("button", { name: /How much is outstanding\?/ }),
    );
    const chat = await screen.findByRole("log", {
      name: "Questions and answers",
    });
    const text = chat.textContent ?? "";
    expect(text).toContain("How much is outstanding?");
    expect(text).toContain("Who are the top vendors?");
    // Oldest first, like it was asked.
    expect(text.indexOf("How much is outstanding?")).toBeLessThan(
      text.indexOf("Who are the top vendors?"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("scrolls the chat to the question that was chosen", async () => {
    const now = new Date();
    page = {
      entries: [
        entry("2", "Who are the top vendors?", now),
        entry(
          "1",
          "How much is outstanding?",
          new Date(now.getTime() - 60_000),
        ),
      ],
      nextBefore: null,
    };
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    open();
    await openHistory();
    fireEvent.click(
      await screen.findByRole("button", { name: /How much is outstanding\?/ }),
    );
    await vi.waitFor(() => expect(scrolled).toContain("turn-h-1-q"));
    // It must not be pulled on to the end of the chat afterwards.
    expect(scrolled[scrolled.length - 1]).toBe("turn-h-1-q");
  });

  it("keeps the chat when the history could not be deleted", async () => {
    deleteFails = true;
    open();
    const box = await screen.findByLabelText("Ask the assistant");
    fireEvent.change(box, { target: { value: "Show invoices" } });
    fireEvent.click(screen.getByRole("button", { name: /Send/ }));
    await vi.waitFor(() => expect(asked).toEqual(["Show invoices"]));
    const chat = screen.getByRole("log", { name: "Questions and answers" });
    await vi.waitFor(() => expect(chat.textContent).toContain("Show invoices"));

    // Not while the answer is still being worked on.
    await vi.waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /Clear chat/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Clear chat and history" }),
    );
    await vi.waitFor(() => expect(deleteCalls).toBe(1));
    // The dialog closes once the attempt is over, and the chat is as it was.
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(chat.textContent).toContain("Show invoices");
  });

  it("says so when there is nothing yet", async () => {
    open();
    await openHistory();
    expect(await screen.findByText(/No questions yet/)).toBeTruthy();
  });

  it("says so when it cannot be loaded, and can try again", async () => {
    failing = true;
    open();
    await openHistory();
    expect(await screen.findByRole("alert")).toBeTruthy();
    failing = false;
    page = {
      entries: [entry("1", "Show invoices", new Date())],
      nextBefore: null,
    };
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Show invoices")).toBeTruthy();
  });
});
