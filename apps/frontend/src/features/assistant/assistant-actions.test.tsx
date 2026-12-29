/** Invoice cards and the confirmed submit and approve actions on the assistant screen. */
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type { AssistantInvoice } from "@/types/assistant";
import type { ChatCard, Confirmation } from "@/types/assistant-chat";
import { cardSummary } from "./turns";
import { ALLOWED, refused, workflow } from "./workflow-fixture";

const MISSING = "Bank statement file missing";

const invoice = (over: Partial<AssistantInvoice> = {}): AssistantInvoice => ({
  invoiceId: "i1",
  fileName: "acme.pdf",
  displayStatus: "NEEDS_REVIEW",
  finished: true,
  error: null,
  invoiceNumber: "INV-1",
  vendorName: "Acme Supplies",
  invoiceDate: "2026-11-25",
  dueDate: null,
  paymentStatus: "UNPAID",
  currency: "USD",
  totalAmount: "450.00",
  validationStatus: "WARNING",
  issues: [],
  fields: [],
  lines: [],
  proposal: null,
  workflow: workflow({
    submit: ALLOWED,
    reviewReasons: ["Tax total differs by 5.00"],
  }),
  ...over,
});

const confirmation: Confirmation = {
  action: "submit",
  invoiceId: "i1",
  invoiceNumber: "INV-1",
  vendorName: "Acme Supplies",
  fileName: "acme.pdf",
  currency: "USD",
  totalAmount: "450.00",
  invoiceDate: "2026-11-25",
  dueDate: null,
  effect: "Sends the invoice to approval.",
  warnings: ["Tax total differs by 5.00"],
  token: "signed-token",
  expiresAt: "2026-12-23T10:10:00.000Z",
};

interface Server {
  invoices: AssistantInvoice[];
  proposals: unknown[];
  confirmations: unknown[];
  confirm: () => Response;
  cards: ChatCard[];
}

function open(over: Partial<Server> = {}) {
  const server: Server = {
    invoices: [invoice()],
    proposals: [],
    confirmations: [],
    confirm: () =>
      json(200, {
        data: {
          action: "submit",
          invoiceId: "i1",
          alreadyDone: false,
          message: "Submitted for approval.",
        },
      }),
    cards: [],
    ...over,
  };
  sessionStorage.setItem(
    "invoiceops.assistant.run.o1.u1",
    JSON.stringify({
      invoices: [],
      invoiceIds: ["i1"],
      statement: {
        status: "NOT_PROVIDED",
        statementId: null,
        message: MISSING,
      },
    }),
  );
  const body = (init?: RequestInit) =>
    JSON.parse(init?.body as string) as unknown;
  stubApi({
    "/assistant/limits": () =>
      json(200, {
        data: { maxInvoices: 5, maxInvoiceMb: 10, maxStatementMb: 5 },
      }),
    "/assistant/results": () =>
      json(200, {
        data: {
          allFinished: true,
          invoices: server.invoices,
          reconciliation: {
            available: false,
            message: MISSING,
            statement: null,
            debitCount: 0,
            unassignedDebitCount: 0,
            debits: [],
          },
        },
      }),
    "/assistant/suggestions": () =>
      json(200, { data: { questions: [], interpreter: "rules" } }),
    "/assistant/chat": () =>
      json(200, {
        data: {
          cards: server.cards,
          intent: null,
          interpreter: { kind: "rules", notice: null },
        },
      }),
    "/assistant/actions/propose": (init) => {
      server.proposals.push(body(init));
      return json(200, { data: confirmation });
    },
    "/assistant/actions/confirm": (init) => {
      server.confirmations.push(body(init));
      return server.confirm();
    },
  });
  renderApp("/assistant", ["invoice.upload", "invoice.view"]);
  return server;
}

const answers = () =>
  screen.getByRole("log", { name: "Questions and answers" });
const card = () =>
  within(answers()).findByRole("region", {
    name: "Submit for approval: INV-1",
  });

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  resetApp();
});

describe("assistant invoice actions", () => {
  it("shows why an invoice needs checking and offers only what the server allows", async () => {
    open();
    const reasons = await screen.findByRole("list", {
      name: "Why INV-1 needs checking",
    });
    expect(reasons.textContent).toContain("Tax total differs by 5.00");
    expect(
      screen.getByRole("button", { name: "Submit for approval: INV-1" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Open review of INV-1" }),
    ).toBeTruthy();
  });

  it("says how questions are read", async () => {
    open();
    expect(
      await screen.findByText(
        "Questions are read by built-in rules (no language model in use).",
      ),
    ).toBeTruthy();
  });

  it("says why nothing is offered", async () => {
    open({
      invoices: [
        invoice({
          workflow: workflow({
            submit: refused("The invoice fails validation"),
          }),
        }),
      ],
    });
    expect(
      await screen.findByText("The invoice fails validation"),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Submit/ })).toBeNull();
  });

  it("changes nothing until the confirmation card is confirmed", async () => {
    const server = open();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Submit for approval: INV-1",
      }),
    );
    const shown = await card();
    expect(server.proposals).toEqual([{ action: "submit", invoiceId: "i1" }]);
    expect(server.confirmations).toEqual([]);

    fireEvent.click(
      within(shown).getByRole("button", { name: "Confirm submission" }),
    );
    expect(
      await within(shown).findByText("Submitted for approval."),
    ).toBeTruthy();
    expect(server.confirmations).toEqual([{ token: "signed-token" }]);
    expect(
      within(shown).queryByRole("button", { name: "Confirm submission" }),
    ).toBeNull();
  });

  it("cancels without calling the server", async () => {
    const server = open({
      cards: [{ type: "confirmation", ...confirmation }],
    });
    fireEvent.change(await screen.findByLabelText("Ask the assistant"), {
      target: { value: "submit INV-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(
      within(await card()).getByRole("button", { name: "Cancel" }),
    );
    expect(
      await within(answers()).findByText("Cancelled. Nothing was changed."),
    ).toBeTruthy();
    expect(server.confirmations).toEqual([]);
  });

  it("shows the server's refusal and keeps the card", async () => {
    open({
      confirm: () =>
        json(409, {
          error: {
            code: "CONFLICT",
            message: "The invoice changed after you were asked to confirm.",
          },
        }),
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Submit for approval: INV-1",
      }),
    );
    const shown = await card();
    fireEvent.click(
      within(shown).getByRole("button", { name: "Confirm submission" }),
    );
    await waitFor(() =>
      expect(within(shown).getByRole("alert").textContent).toContain(
        "The invoice changed",
      ),
    );
  });

  it("compares a possible duplicate side by side", async () => {
    open({
      cards: [
        {
          type: "duplicates",
          scope: "current_upload",
          comparisons: [
            {
              subject: invoice(),
              matches: [
                {
                  kind: "POTENTIAL",
                  decision: "PENDING",
                  reasons: ["Same vendor", "Same total amount"],
                  matched: {
                    invoiceId: "i9",
                    invoiceNumber: "INV-0",
                    vendorName: "Acme Supplies",
                    currency: "USD",
                    totalAmount: "450.00",
                    invoiceDate: "2026-11-20",
                  },
                },
              ],
            },
          ],
        },
      ],
    });
    fireEvent.change(await screen.findByLabelText("Ask the assistant"), {
      target: { value: "any duplicates?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const shown = await within(answers()).findByRole("region", {
      name: "Possible duplicates",
    });
    expect(within(shown).getByRole("cell", { name: "INV-0" })).toBeTruthy();
    expect(shown.textContent).toContain("Same vendor · Same total amount");
  });

  it("sends invoice numbers, never file names or tokens, back as history", () => {
    const summary = cardSummary({ type: "confirmation", ...confirmation });
    expect(summary).toBe("Asked to confirm: submit invoice INV-1");
    expect(
      cardSummary({
        type: "invoices",
        scope: "current_upload",
        title: "Invoices",
        invoices: [invoice({ invoiceNumber: null })],
      }),
    ).toBe("Invoices: an unnumbered invoice");
  });
});
