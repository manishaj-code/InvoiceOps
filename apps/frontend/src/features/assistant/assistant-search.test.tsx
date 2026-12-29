/** Search result cards and what a follow-up question sends back. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InvoiceRow } from "@/types/assistant";
import type { ChatCard, InvoiceSearch } from "@/types/assistant-chat";
import type { CardActions } from "./cards/CardView";
import { InvoiceListCard } from "./cards/InvoiceListCard";
import { lastInvoiceIds, lastQuery, type Turn } from "./turns";
import { workflow } from "./workflow-fixture";

const invoice = (invoiceId: string): InvoiceRow => ({
  invoiceId,
  fileName: `${invoiceId}.pdf`,
  displayStatus: "APPROVED",
  finished: true,
  error: null,
  invoiceNumber: invoiceId.toUpperCase(),
  vendorName: "Acme",
  currency: "USD",
  totalAmount: "100.10",
  invoiceDate: "2026-12-20",
  dueDate: null,
  paymentStatus: "PARTIALLY_PAID",
  workflow: workflow({ approvalStatus: "APPROVED" }),
});

const search = (over: Partial<InvoiceSearch> = {}): InvoiceSearch => ({
  query: { vendor: "Acme" },
  total: 12,
  page: 1,
  pageSize: 10,
  filters: [{ label: "Vendor", value: "Acme" }],
  totals: [
    { currency: "INR", amount: "900.00", count: 1 },
    { currency: "USD", amount: "250.30", count: 11 },
  ],
  notes: [],
  ...over,
});

const card = (
  invoices: InvoiceRow[],
  over: Partial<InvoiceSearch> = {},
): Extract<ChatCard, { type: "invoices" }> => ({
  type: "invoices",
  scope: "organization",
  title: "12 matching invoices",
  invoices,
  search: search(over),
});

const actions = (over: Partial<CardActions> = {}): CardActions => ({
  locale: "en-US",
  idle: true,
  canDownload: false,
  downloading: false,
  onAsk: vi.fn(),
  onNextPage: vi.fn(),
  onNextBankPage: vi.fn(),
  onShowTransaction: vi.fn(),
  onDownload: vi.fn(),
  onPropose: vi.fn(),
  onCompareDuplicates: vi.fn(),
  onProposeRecon: vi.fn(),
  ...over,
});

const show = (value: ReturnType<typeof card>, using = actions()) =>
  render(
    <MemoryRouter>
      <InvoiceListCard card={value} actions={using} />
    </MemoryRouter>,
  );

afterEach(cleanup);

describe("search results card", () => {
  it("shows the filters, each currency apart and the payment state", () => {
    show(card([invoice("a1")]));
    expect(screen.getByText("Vendor: Acme")).toBeTruthy();
    expect(screen.getByText("₹900.00")).toBeTruthy();
    expect(screen.getByText("$250.30")).toBeTruthy();
    expect(screen.getByText("Payment: partly paid")).toBeTruthy();
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
  });

  it("asks for the next page of its own search", () => {
    const onNextPage = vi.fn();
    show(card([invoice("a1")]), actions({ onNextPage }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onNextPage).toHaveBeenCalledWith({ vendor: "Acme" });
  });

  it("says that nothing matched, and offers no further page", () => {
    show(card([], { total: 0, totals: [] }));
    expect(screen.getByText("No invoice matches these filters.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
  });
});

const answer = (id: string, ...cards: ChatCard[]): Turn => ({
  id,
  role: "assistant",
  reader: "rules",
  cards,
});

describe("conversation context", () => {
  const text: ChatCard = { type: "text", text: "Hello", tone: "info" };

  it("remembers the invoices the last answer named", () => {
    const turns = [
      answer("1", card([invoice("a1"), invoice("a2")])),
      answer("2", card([invoice("a3")])),
      answer("3", text),
    ];
    expect(lastInvoiceIds(turns)).toEqual(["a3"]);
    expect(lastInvoiceIds(turns.slice(0, 1))).toEqual(["a1", "a2"]);
    expect(lastInvoiceIds([answer("1", text)])).toEqual([]);
  });

  it("builds a follow-up on the later of figure and search", () => {
    const turns = [answer("1", card([invoice("a1")])), answer("2", text)];
    expect(lastQuery(turns)).toEqual({ search: { vendor: "Acme" } });
    expect(lastQuery([answer("1", text)])).toEqual({});
  });
});
