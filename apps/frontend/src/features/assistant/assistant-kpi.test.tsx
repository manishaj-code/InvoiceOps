/** KPI cards and the follow-up context of the conversation. */
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { KpiCard as Kpi } from "@/types/assistant-chat";
import { KpiCard } from "./cards/KpiCard";
import { lastQuery, type Turn } from "./turns";

const card = (over: Partial<Kpi> = {}): Kpi => ({
  type: "kpi",
  query: { intent: "kpi_overdue" },
  title: "Overdue invoices",
  scope: "organization",
  periodLabel: "All time",
  filters: [{ label: "Period applies to", value: "Due date" }],
  definition: "Approved invoices past their due date.",
  notes: [],
  availability: "available",
  message: null,
  figures: [
    {
      label: "Overdue",
      currency: "USD",
      amount: "250.30",
      count: 2,
      unit: "invoice",
    },
    {
      label: "Overdue",
      currency: "INR",
      amount: "900.00",
      count: 1,
      unit: "invoice",
    },
  ],
  changes: [],
  rate: null,
  records: [
    {
      kind: "invoice",
      id: "i1",
      invoiceId: "i1",
      statementId: null,
      title: "A-1",
      subtitle: "Acme",
      date: "2025-02-10",
      dateLabel: "due",
      currency: "USD",
      amount: "100.10",
    },
  ],
  moreRecords: 2,
  source: "report_outstanding",
  statementId: null,
  asOf: "2026-12-23T10:00:00.000Z",
  ...over,
});

const show = (value: Kpi) =>
  render(
    <MemoryRouter>
      <KpiCard card={value} locale="en-US" />
    </MemoryRouter>,
  );

afterEach(cleanup);

describe("KPI card", () => {
  it("shows each currency apart with scope, period, definition and sources", () => {
    show(card());
    expect(screen.getByText("$250.30")).toBeTruthy();
    expect(screen.getByText("₹900.00")).toBeTruthy();
    expect(screen.getByText(/all records of your organization/i)).toBeTruthy();
    expect(screen.getByText(/Period: All time/)).toBeTruthy();
    expect(
      screen.getByText("Approved invoices past their due date."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "A-1" }).getAttribute("href")).toBe(
      "/invoices/i1",
    );
    expect(
      screen
        .getByRole("link", { name: "Open Outstanding invoices report" })
        .getAttribute("href"),
    ).toBe("/reports?report=outstanding");
    expect(screen.getByText(/2 more not listed/)).toBeTruthy();
  });

  it("shows N/A when there is nothing to divide by, and opens the statement", () => {
    show(
      card({
        title: "Match rate",
        figures: [],
        records: [],
        moreRecords: 0,
        rate: { numerator: 0, denominator: 0, percent: null },
        source: "reconciliation",
        statementId: "s1",
      }),
    );
    expect(screen.getByText("N/A")).toBeTruthy();
    expect(screen.getByText(/0 of 0 money-out/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Open Reconciliation" })
        .getAttribute("href"),
    ).toBe("/reconciliation/s1");
  });

  it("says why there is no figure", () => {
    show(
      card({
        availability: "unavailable",
        message: "No bank statement has been imported.",
        figures: [],
        records: [],
        moreRecords: 0,
      }),
    );
    expect(
      screen.getByText("No bank statement has been imported."),
    ).toBeTruthy();
  });

  it("counts payments, shows the change and links bank rows", () => {
    show(
      card({
        figures: [
          {
            label: "Paid",
            currency: "USD",
            amount: "10.00",
            count: 1,
            unit: "payment",
          },
        ],
        changes: [
          { currency: "USD", difference: "-40.00", percent: "-80.0" },
          { currency: "INR", difference: "5.00", percent: null },
        ],
        records: [
          {
            kind: "transaction",
            id: "t1",
            invoiceId: null,
            statementId: "s1",
            title: "NEFT Acme",
            subtitle: "Unmatched amount",
            date: "2025-02-01",
            dateLabel: "on",
            currency: "USD",
            amount: "20.00",
          },
        ],
        moreRecords: 0,
      }),
    );
    expect(screen.getByText("1 payment")).toBeTruthy();
    expect(screen.getByText("(-80.0%)", { exact: false })).toBeTruthy();
    expect(screen.getByText(/earlier total is zero/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "NEFT Acme" }).getAttribute("href"),
    ).toBe("/reconciliation/s1");
  });
});

describe("last figure", () => {
  it("takes the most recent figure, also after other answers", () => {
    const turns: Turn[] = [
      { id: "1", role: "assistant", reader: "rules", cards: [card()] },
      { id: "2", role: "user", text: "help" },
      {
        id: "3",
        role: "assistant",
        reader: "rules",
        cards: [{ type: "help", title: "You can ask me", questions: [] }],
      },
    ];
    expect(lastQuery(turns).kpi?.query).toEqual({ intent: "kpi_overdue" });
    expect(lastQuery(turns.slice(1)).kpi).toBeUndefined();
  });

  const figure = (
    label: string,
    amount: string,
    count: number,
    currency = "USD",
  ) => ({ label, currency, amount, count, unit: "invoice" as const });

  it("answers a total with tiles only: no table, no record list", () => {
    show(
      card({
        query: { intent: "kpi_outstanding", detail: "summary" },
        title: "Outstanding balance",
        figures: [
          figure("Outstanding", "290.30", 3),
          figure("Overdue", "250.30", 2),
          figure("Not yet due", "40.00", 1),
        ],
        records: [],
        moreRecords: 0,
      }),
    );
    const tiles = screen.getByRole("group", { name: "Figures" });
    expect(tiles.textContent).toContain("Outstanding");
    expect(tiles.textContent).toContain("$290.30");
    expect(tiles.textContent).toContain("Overdue");
    expect(tiles.textContent).toContain("Not yet due");
    expect(tiles.textContent).toContain("3 invoices");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/more not listed/)).toBeNull();
  });

  it("keeps each currency in its own tiles and never adds them up", () => {
    show(
      card({
        figures: [
          figure("Overdue", "250.30", 2),
          figure("Overdue", "900.00", 1, "INR"),
        ],
        records: [],
        moreRecords: 0,
      }),
    );
    const tiles = screen.getByRole("group", { name: "Figures" });
    expect(tiles.textContent).toContain("$250.30");
    expect(tiles.textContent).toContain("₹900.00");
    expect(tiles.textContent).not.toContain("1,150.30");
  });

  it("lists records as a table with headings when they were asked for", () => {
    show(card());
    const table = screen.getByRole("table", {
      name: "Records behind this figure",
    });
    expect(
      Array.from(table.querySelectorAll("th")).map((th) => th.textContent),
    ).toEqual(["Invoice", "Vendor", "Due date", "Amount"]);
    expect(table.textContent).toContain("Acme");
    expect(table.textContent).toContain("$100.10");
  });

  it("keeps the explanation out of the way until it is opened", () => {
    show(card());
    const details = screen
      .getByText("How this is calculated")
      .closest("details");
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain(
      "Approved invoices past their due date.",
    );
  });
});
