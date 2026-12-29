/** The workspace: the message box, what is selected, copying an answer and asking again. */
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type { ChatCard, ChatReply } from "@/types/assistant-chat";
import { answerText } from "./card-text";
import { focusOf } from "./focus";
import type { Turn } from "./turns";
import { workflow } from "./workflow-fixture";

const row = (id: string, number: string) => ({
  invoiceId: id,
  fileName: `${id}.pdf`,
  displayStatus: "APPROVED",
  finished: true,
  error: null,
  invoiceNumber: number,
  vendorName: "Acme Supplies",
  currency: "USD",
  totalAmount: "450.00",
  invoiceDate: "2026-12-20",
  dueDate: null,
  paymentStatus: "UNPAID",
  workflow: workflow(),
});

const list = (...invoices: ReturnType<typeof row>[]): ChatCard => ({
  type: "invoices",
  scope: "organization",
  title: "Matching invoices",
  invoices,
});

const bank: ChatCard = {
  type: "bank_search",
  scope: "organization",
  title: "1 matching bank transaction",
  query: {},
  total: 1,
  page: 1,
  pageSize: 10,
  filters: [{ label: "Direction", value: "Outgoing" }],
  totals: [
    { direction: "outgoing", currency: "USD", amount: "900.00", count: 1 },
  ],
  notes: [],
  rows: [
    {
      transactionId: "x1",
      statementId: "s1",
      fileName: "bank.csv",
      date: "2026-12-21",
      description: "Office rent",
      reference: "REF-2",
      amount: "900.00",
      currency: "USD",
      isCredit: false,
      reconState: "UNMATCHED",
      matched: [],
    },
  ],
};

const assistantTurn = (card: ChatCard): Turn => ({
  id: `a-${card.type}`,
  role: "assistant",
  cards: [card],
  reader: "rules",
});

const reply = (card: ChatCard) =>
  json(200, {
    data: {
      cards: [card],
      intent: null,
      interpreter: { kind: "rules", notice: null },
    } satisfies ChatReply,
  });

let asked: { message: string; context: { history: unknown[] } }[] = [];
let nextAnswer: () => Response;

function open() {
  stubApi({
    "/assistant/limits": () =>
      json(200, {
        data: { maxInvoices: 5, maxInvoiceMb: 10, maxStatementMb: 5 },
      }),
    "/assistant/suggestions": () =>
      json(200, { data: { questions: [], interpreter: "rules" } }),
    "/assistant/chat": (init) => {
      asked.push(JSON.parse(init?.body as string) as (typeof asked)[number]);
      return nextAnswer();
    },
  });
  renderApp("/assistant", ["invoice.upload", "invoice.view"]);
}

const box = () =>
  screen.findByLabelText<HTMLTextAreaElement>("Ask the assistant");
const answers = () =>
  screen.getByRole("log", { name: "Questions and answers" });
const type = async (text: string) =>
  fireEvent.change(await box(), { target: { value: text } });

beforeEach(() => {
  asked = [];
  nextAnswer = () => reply(list(row("i1", "INV-1")));
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  resetApp();
  vi.unstubAllGlobals();
});

describe("assistant message box", () => {
  it("sends on Enter, not on Shift+Enter, and sends one line to the server", async () => {
    open();
    await type("Show invoices\nfrom Acme");
    fireEvent.keyDown(await box(), { key: "Enter", shiftKey: true });
    fireEvent.keyDown(await box(), { key: "Enter", isComposing: true });
    expect(asked).toHaveLength(0);
    fireEvent.keyDown(await box(), { key: "Enter" });
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0].message).toBe("Show invoices from Acme");
    expect((await box()).value).toBe("");
    expect(document.activeElement).toBe(await box());
  });
});

describe("asking again", () => {
  it("replaces the failed question and its error with the new attempt", async () => {
    nextAnswer = () =>
      json(500, { error: { code: "INTERNAL", message: "Server fault" } });
    open();
    await type("Show all invoices");
    fireEvent.keyDown(await box(), { key: "Enter" });
    const retry = await screen.findByRole("button", { name: "Try again" });

    nextAnswer = () => reply(list(row("i1", "INV-1")));
    fireEvent.click(retry);
    await within(answers()).findByText("Matching invoices");
    expect(within(answers()).queryByText(/I could not answer that/)).toBeNull();
    expect(within(answers()).getAllByText("Show all invoices")).toHaveLength(1);
    expect(asked[1]).toEqual(asked[0]);
  });

  it("is not offered when the server refused the question", async () => {
    nextAnswer = () =>
      json(403, { error: { code: "FORBIDDEN", message: "Not allowed" } });
    open();
    await type("Show all invoices");
    fireEvent.keyDown(await box(), { key: "Enter" });
    await within(answers()).findByText(/I could not answer that: Not allowed/);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

describe("copying an answer", () => {
  it("copies the records with their links", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    open();
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await type("Show all invoices");
    fireEvent.keyDown(await box(), { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Copy answer" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText).toHaveBeenCalledWith(
      `Matching invoices\nINV-1 · Acme Supplies · USD 450.00 · ${window.location.origin}/invoices/i1`,
    );
  });

  it("keeps the amounts and totals of a bank search", () => {
    const text = answerText([bank], "https://app");
    expect(text).toContain("Total outgoing: USD 900.00 · 1 row(s)");
    expect(text).toContain("https://app/reconciliation/s1");
  });
});

describe("what is selected", () => {
  it("names the invoice and links to it", async () => {
    open();
    expect(screen.queryByText("Selected in this chat")).toBeNull();
    await type("Show INV-1");
    fireEvent.keyDown(await box(), { key: "Enter" });
    const panel = await screen.findByRole("region", {
      name: "Selected in this chat",
    });
    expect(
      within(panel).getByRole("link", { name: "INV-1" }).getAttribute("href"),
    ).toBe("/invoices/i1");
    expect(panel.textContent).toContain("mean this one");
  });

  it("follows the latest answer, as the next question does", () => {
    const invoices = assistantTurn(
      list(row("i1", "INV-1"), row("i2", "INV-2")),
    );
    const both = focusOf([invoices], null);
    expect(both.invoices.map((i) => i.number)).toEqual(["INV-1", "INV-2"]);
    expect(both.transactions).toEqual([]);

    const later = focusOf([invoices, assistantTurn(bank)], null);
    expect(later.transactions).toMatchObject([
      { id: "x1", description: "Office rent", statementId: "s1" },
    ]);
    // The invoices stay the ones "it" means; a later invoice answer drops the bank row.
    expect(later.invoices).toHaveLength(2);
    expect(focusOf([assistantTurn(bank), invoices], null).transactions).toEqual(
      [],
    );
  });
});
