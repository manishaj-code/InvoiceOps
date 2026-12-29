/** Bank row cards and confirmed reconciliation actions on the assistant screen. */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, resetApp, stubApi } from "@/test-utils";
import type {
  ReconConfirmation,
  ReconTarget,
  TransactionRow,
} from "@/types/assistant-chat";
import { ReconConfirmationCard } from "./cards/ReconConfirmationCard";
import { StatementCard } from "./cards/StatementCard";
import { TransactionsCard } from "./cards/TransactionsCard";

const row = (over: Partial<TransactionRow> = {}): TransactionRow => ({
  transactionId: "t1",
  rowNumber: 1,
  date: "2026-03-05",
  description: "Wire Acme",
  reference: "",
  amount: "350.00",
  unmatchedAmount: "350.00",
  currency: "USD",
  reconState: "SUGGESTED",
  isCredit: false,
  suggestions: [],
  invoiceOptions: [],
  allocateOptions: [],
  manualOptions: [],
  matched: [],
  manualReason: null,
  ...over,
});

const rejection: ReconConfirmation = {
  action: "reject_match",
  statementId: "s1",
  transactionId: "t1",
  title: "Reject suggestion",
  details: [{ label: "Payment", value: "PAY-1 Acme" }],
  effect: "Removes the suggestion.",
  warnings: [],
  reasonRequired: true,
  token: "signed-token",
  expiresAt: "2026-12-23T10:10:00.000Z",
};

function show(element: React.ReactElement) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const rows = (
  list: TransactionRow[],
  onPropose: (target: ReconTarget) => void = () => undefined,
) =>
  show(
    <TransactionsCard
      statementId="s1"
      total={list.length}
      transactions={list}
      locale="en-US"
      busy={false}
      onPropose={onPropose}
    />,
  );

afterEach(() => {
  cleanup();
  resetApp();
});

const statement = (exactSuggestions: number) => ({
  statementId: "s1",
  fileName: "march.csv",
  transactions: 3,
  matched: 0,
  partiallyMatched: 0,
  suggested: 2,
  unmatched: 1,
  credits: 0,
  exactSuggestions,
});

describe("statement card", () => {
  it("offers to confirm the exact matches together, by number", () => {
    const onPropose = vi.fn();
    show(
      <StatementCard card={statement(2)} busy={false} onPropose={onPropose} />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Confirm all exact matches (2)" }),
    );

    expect(onPropose).toHaveBeenCalledWith({
      action: "confirm_exact",
      statementId: "s1",
    });
  });

  it("offers nothing to confirm when there is no exact suggestion", () => {
    show(
      <StatementCard card={statement(0)} busy={false} onPropose={vi.fn()} />,
    );

    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("bank row cards", () => {
  it("asks for a confirmation naming the row and the suggestion", () => {
    const onPropose = vi.fn();
    rows(
      [
        row({
          suggestions: [
            {
              matchId: "m1",
              paymentId: "p1",
              paymentNumber: "PAY-1",
              vendorName: "Acme",
              amount: "350.00",
              matchClass: "EXACT_MATCH",
              reasons: ["Amounts are equal"],
              canConfirm: true,
            },
          ],
        }),
      ],
      onPropose,
    );

    fireEvent.click(screen.getByRole("button", { name: "Confirm PAY-1" }));

    expect(onPropose).toHaveBeenCalledWith({
      action: "confirm_match",
      statementId: "s1",
      transactionId: "t1",
      matchId: "m1",
    });
  });

  it("offers no action on a row a person has to handle, and says why", () => {
    rows([row({ isCredit: true, manualReason: "Money received: review it." })]);

    expect(screen.getByText("Money received: review it.")).toBeTruthy();
    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["Find matches"]);
  });

  it("sends a rejection only with a reason, and shows the outcome", async () => {
    const sent: unknown[] = [];
    stubApi({
      "/assistant/actions/confirm": (init) => {
        sent.push(JSON.parse(init?.body as string));
        return json(200, {
          data: { alreadyDone: false, message: "Suggestion rejected." },
        });
      },
    });
    show(<ReconConfirmationCard card={rejection} />);
    const confirm = screen.getByRole("button", { name: "Confirm" });
    expect(confirm).toHaveProperty("disabled", true);

    fireEvent.change(screen.getByLabelText("Why is this suggestion wrong?"), {
      target: { value: "Another vendor" },
    });
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Suggestion rejected.",
      ),
    );
    expect(sent).toEqual([{ token: "signed-token", reason: "Another vendor" }]);
  });
});
