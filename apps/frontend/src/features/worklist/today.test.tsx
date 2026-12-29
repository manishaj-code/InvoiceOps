import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type { WorkItem, Worklist } from "@/types/worklist";

const item = (extra: Partial<WorkItem>): WorkItem => ({
  key: "invoice:1",
  level: 1,
  title: "INV-1031",
  subtitle: "Acme",
  reason: "Approved, overdue by 6 days",
  nextStep: "Record payment",
  href: "/payments/new?invoiceId=1",
  amount: "84000.00",
  currency: "INR",
  ...extra,
});

function open(work: Partial<Worklist>) {
  const data = {
    items: [],
    total: 0,
    omitted: 0,
    today: "2026-12-25",
    ...work,
  };
  stubApi({ "/worklist": () => json(200, { data }) });
  return renderApp("/today", ["dashboard.view"]);
}

afterEach(resetApp);

describe("Daily Operations", () => {
  it("lists the work by level, each with a link to its next step", async () => {
    open({
      items: [
        item({}),
        item({
          key: "bank:1",
          level: 4,
          title: "4 bank rows unmatched",
          subtitle: "nov.csv",
          nextStep: "Reconcile",
          href: "/reconciliation/s1",
          amount: "900.00",
        }),
      ],
      total: 3,
      omitted: 1,
    });

    const now = await screen.findByRole("region", { name: "Act now" });
    expect(
      within(now)
        .getByRole("link", { name: "Record payment: INV-1031" })
        .getAttribute("href"),
    ).toBe("/payments/new?invoiceId=1");
    expect(now.textContent).toContain("84,000.00");
    const rows = screen.getByRole("region", { name: "Bank rows" });
    expect(within(rows).getByRole("link").getAttribute("href")).toBe(
      "/reconciliation/s1",
    );
    expect(screen.getByText(/1 more item is not shown/)).toBeTruthy();
    expect(screen.getByLabelText("3 in total")).toBeTruthy();
  });

  it("says so when there is nothing to do", async () => {
    open({});
    expect(await screen.findByText("Nothing needs you today")).toBeTruthy();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    stubApi({
      "/worklist": () =>
        json(403, { error: { code: "FORBIDDEN", message: "Not allowed" } }),
    });
    renderApp("/today", ["dashboard.view"]);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByText("Not allowed")).toBeTruthy();
  });
});
