/**
 * What a card says must not depend on the card staying on screen: a confirmed or cancelled
 * action stays so after leaving the page, and a figure or a shared number says what it is about.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json } from "@/test-utils";
import type { Confirmation, KpiCard as Kpi } from "@/types/assistant-chat";
import { CardView, type CardActions } from "./cards/CardView";
import { ConfirmationCard } from "./cards/ConfirmationCard";
import { KpiCard } from "./cards/KpiCard";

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
  warnings: [],
  token: "signed-token",
  expiresAt: "2026-12-23T10:10:00.000Z",
};

const show = (element: ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );

const button = (name: string) => screen.queryByRole("button", { name });

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("an action card after it was left and shown again", () => {
  const card = <ConfirmationCard card={confirmation} locale="en-US" />;

  it("still says it was cancelled", () => {
    show(card);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    cleanup();

    show(card);
    expect(screen.getByText("Cancelled. Nothing was changed.")).toBeTruthy();
    expect(button("Confirm submission")).toBeNull();
  });

  it("still says what was done, also when it finished while away", async () => {
    let answer: (response: Response) => void = () => {};
    const request = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    vi.stubGlobal("fetch", request);
    const client = new QueryClient();
    const mount = () =>
      render(
        <QueryClientProvider client={client}>
          <MemoryRouter>{card}</MemoryRouter>
        </QueryClientProvider>,
      );
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Confirm submission" }));
    cleanup();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));

    mount();
    // Still running: it cannot be confirmed a second time.
    expect(
      screen
        .getByRole("button", { name: "Confirm submission" })
        .hasAttribute("disabled"),
    ).toBe(true);
    cleanup();

    answer(
      json(200, {
        data: {
          action: "submit",
          invoiceId: "i1",
          alreadyDone: false,
          message: "Submitted for approval.",
        },
      }),
    );
    await waitFor(() => expect(client.isMutating()).toBe(0));
    mount();
    expect(screen.getByText("Submitted for approval.")).toBeTruthy();
    expect(button("Confirm submission")).toBeNull();
  });
});

describe("a figure narrowed to one vendor", () => {
  const figure: Kpi = {
    type: "kpi",
    query: { intent: "kpi_outstanding" },
    title: "Outstanding",
    scope: "organization",
    periodLabel: "All time",
    filters: [
      { label: "Period applies to", value: "Invoice date" },
      { label: "Vendor", value: "Zephyr Supplies" },
      { label: "Currency", value: "USD" },
    ],
    definition: "",
    notes: [],
    availability: "available",
    message: null,
    figures: [],
    rate: null,
    changes: [],
    records: [],
    moreRecords: 0,
    statementId: null,
    source: "invoices",
    asOf: "2026-12-25T00:00:00.000Z",
  };

  it("says which vendor and currency without opening the details", () => {
    show(<KpiCard card={figure} locale="en-US" />);
    const scope = screen.getByText(/Data scope:/);
    expect(scope.textContent).toContain("Vendor: Zephyr Supplies");
    expect(scope.textContent).toContain("Currency: USD");
    expect(scope.textContent).not.toContain("all records");
  });
});

describe("a text that is about several records", () => {
  it("links each of them", () => {
    show(
      <CardView
        card={{
          type: "text",
          tone: "info",
          text: "Which one?",
          links: [{ label: "Acme, USD 1.00", to: "/invoices/a" }],
        }}
        actions={{} as CardActions}
      />,
    );
    expect(
      screen.getByRole("link", { name: "Acme, USD 1.00" }).getAttribute("href"),
    ).toBe("/invoices/a");
  });
});
