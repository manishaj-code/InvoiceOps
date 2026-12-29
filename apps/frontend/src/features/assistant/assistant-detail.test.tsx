/** The invoice detail card and what "it" means after it. */
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InvoiceDetailCard } from "@/types/assistant-chat";
import type { CardActions } from "./cards/CardView";
import { InvoiceDetailCardView } from "./cards/InvoiceDetailCardView";
import { cardSummary, lastInvoiceIds } from "./turns";
import { workflow } from "./workflow-fixture";

const card = (over: Partial<InvoiceDetailCard> = {}): InvoiceDetailCard => ({
  type: "invoice_detail",
  scope: "organization",
  aspect: "tax",
  answer: "The tax on INV-1 is INR 18.00.",
  invoice: {
    invoiceId: "i1",
    fileName: "a.pdf",
    displayStatus: "APPROVED",
    finished: true,
    error: null,
    invoiceNumber: "INV-1",
    vendorName: "Acme",
    currency: "USD",
    subtotal: "100.00",
    taxTotal: "18.00",
    totalAmount: "118.00",
    invoiceDate: "2026-01-01",
    dueDate: null,
    paymentStatus: "PARTIALLY_PAID",
    validationStatus: "VALID",
    issues: [],
    fields: [
      {
        fieldKey: "customer.shipToAddress",
        value: "12 Dock Road",
        rawText: "12 Dock Road",
        confidence: "91.50",
        reviewRequired: true,
        source: "TEXTRACT",
        page: 1,
      },
    ],
    lines: [],
    proposal: null,
    workflow: workflow({ approvalStatus: "APPROVED" }),
  },
  approvals: [
    { action: "APPROVED", by: "Priya", comment: null, at: "2026-01-02T00:00Z" },
  ],
  duplicates: [],
  payments: {
    outstanding: "78.00",
    allocated: "40.00",
    adjusted: "0.00",
    allocations: [
      {
        paymentNumber: "PAY-1",
        paymentDate: "2026-01-05",
        reference: "UTR9",
        amount: "40.00",
        reversed: false,
      },
    ],
    adjustments: [],
  },
  matches: [],
  mentions: null,
  ...over,
});

const actions: CardActions = {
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
};

const show = (value: InvoiceDetailCard) =>
  render(
    <MemoryRouter>
      <InvoiceDetailCardView card={value} actions={actions} />
    </MemoryRouter>,
  );

afterEach(cleanup);

describe("invoice detail card", () => {
  it("leads with the answer and lists the stored records", () => {
    show(card());
    expect(screen.getByText("The tax on INV-1 is INR 18.00.")).toBeTruthy();
    expect(screen.getByText("Ship-to address")).toBeTruthy();
    expect(screen.getByText("91.50% · check")).toBeTruthy();
    expect(screen.getByText("Priya")).toBeTruthy();
    expect(screen.getByText("Ref UTR9")).toBeTruthy();
    expect(screen.getByText("Outstanding")).toBeTruthy();
    expect(screen.getByRole("button", { name: "View document" })).toBeTruthy();
  });

  it("says which records the role cannot see, and states no amount for them", () => {
    show(card({ payments: null, matches: null }));
    expect(
      screen.getByText("Your role cannot see payment records."),
    ).toBeTruthy();
    expect(
      screen.getByText("Your role cannot see bank reconciliation."),
    ).toBeTruthy();
    expect(screen.queryByText("Outstanding")).toBeNull();
  });

  it('is what "it" means in the next question', () => {
    const value = card();
    expect(
      lastInvoiceIds([
        { id: "1", role: "assistant", reader: "rules", cards: [value] },
      ]),
    ).toEqual(["i1"]);
    expect(cardSummary(value)).toBe(value.answer);
  });
});
