/** The comparison card, matching by hand, unmatching and splits on the assistant screen. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetApp } from "@/test-utils";
import type {
  ComparisonCandidate,
  ComparisonCard,
  ReconConfirmation,
  ReconTarget,
  TransactionRow,
} from "@/types/assistant-chat";
import { ComparisonCardView } from "./cards/ComparisonCardView";
import { ReconConfirmationCard } from "./cards/ReconConfirmationCard";
import { TransactionsCard } from "./cards/TransactionsCard";
import { lastInvoiceIds, lastTransactionIds } from "./turns";

const row: TransactionRow = {
  transactionId: "t1",
  rowNumber: 1,
  date: "2026-03-05",
  description: "Wire Acme",
  reference: "",
  amount: "500.00",
  unmatchedAmount: "500.00",
  currency: "USD",
  reconState: "UNMATCHED",
  isCredit: false,
  suggestions: [],
  invoiceOptions: [],
  allocateOptions: [],
  manualOptions: [],
  matched: [],
  manualReason: null,
};

const candidate = (
  over: Partial<ComparisonCandidate> = {},
): ComparisonCandidate => ({
  invoiceId: "i1",
  invoiceNumber: "INV-1",
  vendorName: "Acme",
  currency: "USD",
  totalAmount: "300.00",
  allocatedAmount: "0.00",
  outstanding: "300.00",
  paymentStatus: "UNPAID",
  approvalStatus: "APPROVED",
  allocations: [],
  proposed: "300.00",
  difference: "200.00",
  checks: [
    { label: "currency", matched: true, detail: "Both are in USD" },
    { label: "amount", matched: false, detail: "Bank 500.00, outstanding 300.00" },
  ],
  matchClass: "UNMATCHED",
  canRecord: true,
  blocked: null,
  manualOptions: [],
  allocate: null,
  ...over,
});

const card = (over: Partial<ComparisonCard> = {}): ComparisonCard => ({
  type: "comparison",
  statementId: "s1",
  transaction: row,
  candidates: [candidate()],
  split: null,
  notes: [],
  ...over,
});

const show = (element: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );

const compare = (
  value: ComparisonCard,
  onPropose: (target: ReconTarget) => void = () => undefined,
) =>
  show(
    <ComparisonCardView
      card={value}
      locale="en-US"
      busy={false}
      onPropose={onPropose}
    />,
  );

afterEach(() => {
  cleanup();
  resetApp();
});

describe("comparison card", () => {
  it("shows what differs and asks to record for the named invoice", () => {
    const onPropose = vi.fn();
    compare(card(), onPropose);

    expect(screen.getByLabelText("Differs")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Record payment for INV-1" }),
    );

    expect(onPropose).toHaveBeenCalledWith({
      action: "record_payment",
      invoiceId: "i1",
      statementId: "s1",
      transactionId: "t1",
    });
  });

  it("offers no action when the invoice cannot be paid, and says why", () => {
    compare(
      card({
        candidates: [
          candidate({
            canRecord: false,
            proposed: null,
            blocked: "The invoice is not approved.",
          }),
        ],
      }),
    );

    expect(screen.getByText("The invoice is not approved.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("sends a split with every invoice in order", () => {
    const onPropose = vi.fn();
    compare(
      card({
        split: {
          action: "record_payment",
          invoiceIds: ["i1", "i2"],
          paymentId: null,
          paymentNumber: null,
          lines: [
            { invoiceNumber: "INV-1", outstanding: "300.00", amount: "300.00" },
            { invoiceNumber: "INV-2", outstanding: "250.00", amount: "200.00" },
          ],
          leftover: "0.00",
        },
      }),
      onPropose,
    );

    fireEvent.click(screen.getByRole("button", { name: "Review this split" }));

    expect(onPropose).toHaveBeenCalledWith({
      action: "record_payment",
      invoiceIds: ["i1", "i2"],
      statementId: "s1",
      transactionId: "t1",
    });
  });

  it("is what a follow-up means by this payment and this invoice", () => {
    const turns = [
      {
        id: "a",
        role: "assistant" as const,
        cards: [card()],
        reader: null,
      },
    ];

    expect(lastTransactionIds(turns)).toEqual(["t1"]);
    expect(lastInvoiceIds(turns)).toEqual(["i1"]);
  });
});

describe("bank row actions", () => {
  it("offers to match by hand and to unmatch", () => {
    const onPropose = vi.fn();
    show(
      <TransactionsCard
        statementId="s1"
        total={1}
        transactions={[
          {
            ...row,
            manualOptions: [
              {
                paymentId: "p1",
                paymentNumber: "PAY-1",
                vendorName: "Acme",
                amount: "500.00",
                invoiceNumbers: [],
              },
            ],
            matched: [
              {
                matchId: "m2",
                paymentId: "p2",
                paymentNumber: "PAY-2",
                vendorName: "Acme",
                amount: "100.00",
                invoiceNumbers: ["INV-9"],
              },
            ],
          },
        ]}
        locale="en-US"
        busy={false}
        onPropose={onPropose}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Match 500.00 USD to payment PAY-1" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Unmatch PAY-2" }));

    expect((onPropose.mock.calls as [ReconTarget][]).map(([target]) => target)).toEqual([
      {
        action: "manual_match",
        paymentId: "p1",
        statementId: "s1",
        transactionId: "t1",
      },
      {
        action: "unmatch",
        matchId: "m2",
        statementId: "s1",
        transactionId: "t1",
      },
    ]);
  });

  it("asks why before reversing a match", () => {
    const confirmation: ReconConfirmation = {
      action: "unmatch",
      statementId: "s1",
      transactionId: "t1",
      title: "Unmatch",
      details: [],
      effect: "Reverses the confirmed match.",
      warnings: [],
      reasonRequired: true,
      token: "signed",
      expiresAt: "2026-12-24T10:00:00.000Z",
    };
    show(<ReconConfirmationCard card={confirmation} />);

    expect(
      screen.getByLabelText("Why is this match being reversed?"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm" })).toHaveProperty(
      "disabled",
      true,
    );
  });
});
