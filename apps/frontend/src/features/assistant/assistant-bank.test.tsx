/** Bank row search and history cards, and what "that payment" sends back. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BankSearchCard, ChatCard, ReconHistoryCard } from "@/types/assistant-chat";
import { BankSearchCardView } from "./cards/BankSearchCardView";
import type { CardActions } from "./cards/CardView";
import { ReconHistoryCardView } from "./cards/ReconHistoryCardView";
import { lastQuery, lastTransactionIds, type Turn } from "./turns";

const bank: BankSearchCard = {
  type: "bank_search",
  scope: "organization",
  title: "12 matching bank transactions",
  query: { direction: "outgoing" },
  total: 12,
  page: 1,
  pageSize: 10,
  filters: [{ label: "Direction", value: "Money out" }],
  totals: [
    { direction: "outgoing", currency: "INR", amount: "1200.00", count: 1 },
    { direction: "outgoing", currency: "USD", amount: "850.10", count: 11 },
  ],
  notes: ["A bank row does not show that an invoice is paid."],
  rows: [
    {
      transactionId: "t1",
      statementId: "s1",
      fileName: "march.csv",
      date: "2026-03-05",
      description: "Wire exact",
      reference: "PAYREF001",
      amount: "350.00",
      currency: "USD",
      isCredit: false,
      reconState: "MATCHED",
      matched: [{ paymentNumber: "PAY-1", invoiceNumbers: ["INV-1"] }],
    },
  ],
};

const actions = (): CardActions => ({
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
});

const answer = (card: ChatCard): Turn => ({
  id: Math.random().toString(),
  role: "assistant",
  cards: [card],
  reader: "rules",
});

afterEach(cleanup);

describe("bank search card", () => {
  it("shows each currency apart, pages and picks a row", () => {
    const using = actions();
    render(<BankSearchCardView card={bank} actions={using} />);
    expect(screen.getByText("₹1,200.00")).toBeTruthy();
    expect(screen.getByText("$850.10")).toBeTruthy();
    expect(screen.getByText(/PAY-1 for INV-1/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(using.onNextBankPage).toHaveBeenCalledWith({ direction: "outgoing" });
    fireEvent.click(screen.getByRole("button", { name: /Show the row of 2026-03-05/ }));
    expect(using.onShowTransaction).toHaveBeenCalledWith("t1");
  });

  it("is what a follow-up and \"that payment\" build on", () => {
    expect(lastQuery([answer(bank)])).toEqual({ bankSearch: bank.query });
    expect(lastTransactionIds([answer(bank)])).toEqual(["t1"]);
  });

  it("stops meaning a bank row once an invoice was answered about", () => {
    const invoices = {
      type: "invoices",
      scope: "organization",
      title: "Invoices",
      invoices: [{ invoiceId: "i1" }],
    } as ChatCard;
    expect(lastTransactionIds([answer(bank), answer(invoices)])).toEqual([]);
  });
});

describe("reconciliation history card", () => {
  it("names who confirmed and who reversed", () => {
    const card: ReconHistoryCard = {
      type: "recon_history",
      scope: "organization",
      total: 1,
      entries: [
        {
          matchId: "m1",
          transactionId: "t1",
          status: "REVERSED",
          transactionDate: "2026-03-05",
          description: "Wire exact",
          amount: "350.00",
          currency: "USD",
          paymentNumber: "PAY-1",
          decidedBy: "Priya",
          decidedAt: "2026-03-06T00:00:00Z",
          reversedBy: "Sam",
          reversedAt: "2026-03-07T00:00:00Z",
          reversalReason: "Wrong payment",
        },
      ],
    };
    render(<ReconHistoryCardView card={card} locale="en-US" />);
    expect(screen.getByText(/Confirmed by Priya on 2026-03-06/)).toBeTruthy();
    expect(screen.getByText(/by Sam on 2026-03-07/)).toBeTruthy();
    expect(screen.getByText(/Reason: Wrong payment/)).toBeTruthy();
  });
});