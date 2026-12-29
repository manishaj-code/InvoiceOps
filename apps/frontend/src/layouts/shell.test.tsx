import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type { Capability } from "@/types/auth";
import { crumbsFor } from "./crumb-trails";
import { staticSections } from "./command-items";
import { goShortcuts } from "./shortcuts";

afterEach(() => {
  resetApp();
  window.localStorage.clear();
});

const ALL: Capability[] = [
  "dashboard.view",
  "invoice.view",
  "invoice.upload",
  "vendor.view",
  "payment.view",
  "payment.write",
  "recon.manage",
  "bank.import",
  "report.view",
  "user.manage",
  "org.manage",
];

const invoiceRow = {
  id: "i1",
  invoiceNumber: "INV-4411",
  vendor: { id: "v1", name: "Acme Supplies" },
  fileName: "inv-4411.pdf",
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 0, confirmed: 0, copies: 0 },
  processingStatus: "UPLOADED",
  reviewStatus: "NOT_REVIEWED",
  approvalStatus: "PENDING",
  paymentStatus: "UNPAID",
  displayStatus: "UPLOADED",
  validationStatus: null,
  providerMode: null,
  document: null,
  isDemo: false,
  version: 1,
  submittedById: null,
  counts: { fields: 0, lineItems: 0, approvals: 0 },
};

describe("crumbsFor", () => {
  it("reads fixed paths before their id siblings", () => {
    expect(crumbsFor("/invoices/upload", null).map((c) => c.label)).toEqual([
      "Invoices",
      "Upload",
    ]);
    expect(crumbsFor("/payments/new", null).map((c) => c.label)).toEqual([
      "Payments",
      "Record payment",
    ]);
  });

  it("uses the name a detail page reports, else a generic label", () => {
    expect(crumbsFor("/invoices/abc", "INV-1").at(-1)?.label).toBe("INV-1");
    expect(crumbsFor("/invoices/abc", null).at(-1)?.label).toBe("Invoice");
  });

  it("links parents, not the current page, and leaves group labels unlinked", () => {
    const [parent, current] = crumbsFor("/reconciliation/s1", "march.csv");
    expect(parent.to).toBe("/reconciliation");
    expect(current.to).toBeUndefined();
    expect(crumbsFor("/settings/users", null)[0]).toEqual({
      label: "Settings",
    });
  });

  it("has no trail for an unknown path", () => {
    expect(crumbsFor("/nope", null)).toEqual([]);
  });
});

describe("staticSections", () => {
  it("offers only what the capabilities allow", () => {
    const labels = (caps: Capability[]) =>
      staticSections(caps, "").flatMap((section) =>
        section.items.map((item) => item.label),
      );
    expect(labels(["invoice.view"])).toEqual([
      "Invoices",
      "Review queue",
      "Profile",
    ]);
    expect(labels(ALL)).toContain("Upload bank statement");
    expect(labels(["invoice.view"])).not.toContain("Upload invoices");
  });

  it("filters by what was typed, ignoring case", () => {
    const items = staticSections(ALL, "PAY").flatMap((section) =>
      section.items.map((i) => i.label),
    );
    expect(items).toEqual(["Payments", "Record payment"]);
  });
});

describe("app shell", () => {
  it("groups navigation by permission and hides empty groups", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view", "invoice.view"]);
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Dashboard", "Daily Operations", "Invoices", "Review queue"]);
    expect(within(nav).queryByText("Money")).toBeNull();
    expect(within(nav).queryByText("Admin")).toBeNull();
  });

  it("shows the admin group only with admin capabilities", async () => {
    stubApi({});
    renderApp("/", ALL);
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getByText("Admin")).toBeDefined();
    expect(within(nav).getByRole("link", { name: "Users" })).toBeDefined();
  });

  it("shows the AI Assistant as a card below the navigation, only for uploaders", async () => {
    stubApi({});
    renderApp("/", ALL);
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(
      within(nav).queryByRole("link", { name: /AI Assistant/ }),
    ).toBeNull();
    const card = screen.getByRole("link", { name: /AI Assistant/ });
    expect(card.textContent).toContain("Ask anything...");
    expect(card.getAttribute("href")).toBe("/assistant");
  });

  it("hides the AI Assistant card from users who cannot upload", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view", "invoice.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    expect(screen.queryByRole("link", { name: /AI Assistant/ })).toBeNull();
  });

  it("puts the upload shortcut in the top bar only for uploaders", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    expect(screen.queryByRole("link", { name: "Upload" })).toBeNull();
  });

  it("shows the breadcrumb with the invoice name reported by the page", async () => {
    stubApi({
      "/invoices/i1": () => json(200, { data: invoiceRow }),
    });
    renderApp("/invoices/i1", ["invoice.view"]);
    const crumbs = await screen.findByRole("navigation", {
      name: "Breadcrumb",
    });
    await waitFor(() =>
      expect(
        within(crumbs).getByText("INV-4411").getAttribute("aria-current"),
      ).toBe("page"),
    );
    expect(
      within(crumbs)
        .getByRole("link", { name: "Invoices" })
        .getAttribute("href"),
    ).toBe("/invoices");
  });

  it("collapses to a rail, keeps accessible names, and remembers the choice", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view"]);
    fireEvent.click(
      await screen.findByRole("button", { name: "Collapse sidebar" }),
    );
    expect(
      screen.getByRole("link", { name: "Dashboard" }).getAttribute("title"),
    ).toBe("Dashboard");
    expect(window.localStorage.getItem("invoiceops.sidebar")).toBe("rail");
    expect(
      screen.getByRole("button", { name: "Expand sidebar" }),
    ).toBeDefined();
  });

  it("skips to the main content", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view"]);
    const skip = await screen.findByRole("link", {
      name: "Skip to main content",
    });
    expect(skip.getAttribute("href")).toBe("#main");
    expect(document.getElementById("main")).not.toBeNull();
  });
});

describe("command palette", () => {
  const open = () => fireEvent.keyDown(window, { key: "k", ctrlKey: true });

  it("opens with Ctrl+K, finds an invoice through the API and navigates to it", async () => {
    const fetchMock = stubApi({
      "/invoices": () =>
        json(200, {
          data: [invoiceRow],
          meta: { page: 1, pageSize: 20, total: 1 },
        }),
      "/vendors": () =>
        json(200, { data: [], meta: { page: 1, pageSize: 5, total: 0 } }),
    });
    const router = renderApp("/", [
      "dashboard.view",
      "invoice.view",
      "vendor.view",
    ]);
    await screen.findByRole("navigation", { name: "Main" });

    open();
    const input = await screen.findByRole("combobox", { name: /Search pages/ });
    expect(screen.getByRole("option", { name: /Dashboard/ })).toBeDefined();
    // Typing fewer than two characters does not call the API.
    fireEvent.change(input, { target: { value: "a" } });
    expect(
      fetchMock.mock.calls.some(([url]) => (url as string).includes("q=a")),
    ).toBe(false);

    fireEvent.change(input, { target: { value: "INV" } });
    const option = await screen.findByRole(
      "option",
      { name: /INV-4411/ },
      { timeout: 5000 },
    );
    fireEvent.click(option);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/invoices/i1"),
    );
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull());
  });

  it("moves with the arrow keys and opens the chosen page with Enter", async () => {
    stubApi({});
    const router = renderApp("/", ["dashboard.view", "invoice.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    open();
    const input = await screen.findByRole("combobox", { name: /Search pages/ });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/today"),
    );
  });

  it("shows the total beside an invoice result", async () => {
    stubApi({
      "/invoices": () =>
        json(200, {
          data: [{ ...invoiceRow, totalAmount: "1250.00", currency: "USD" }],
          meta: { page: 1, pageSize: 20, total: 1 },
        }),
      "/vendors": () =>
        json(200, { data: [], meta: { page: 1, pageSize: 5, total: 0 } }),
    });
    renderApp("/", ["dashboard.view", "invoice.view", "vendor.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    open();
    fireEvent.change(
      await screen.findByRole("combobox", { name: /Search pages/ }),
      {
        target: { value: "INV" },
      },
    );
    const option = await screen.findByRole(
      "option",
      { name: /INV-4411/ },
      { timeout: 5000 },
    );
    expect(option.textContent).toContain("1,250.00");
  });

  it("clears the search with its button and lists the page letters", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view", "invoice.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    open();
    const input = await screen.findByRole("combobox", { name: /Search pages/ });
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
    fireEvent.change(input, { target: { value: "inv" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect((input as HTMLInputElement).value).toBe("");
    const goTo = staticSections(["invoice.view"], "")[0].items.find(
      (i) => i.to === "/invoices",
    );
    expect(goTo?.keys).toEqual(["g", "i"]);
  });

  it("offers no actions the user may not take", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    open();
    await screen.findByRole("combobox", { name: /Search pages/ });
    expect(
      screen.queryByRole("option", { name: /Upload invoices/ }),
    ).toBeNull();
  });
});

describe("keyboard shortcuts", () => {
  it("lists only the pages a user may open, with their letters", () => {
    expect(
      goShortcuts(["invoice.view"]).map((s) => `${s.key}:${s.to}`),
    ).toEqual(["i:/invoices", "r:/reviews"]);
    expect(goShortcuts(ALL).map((s) => s.key)).toEqual([
      "d",
      "t",
      "i",
      "r",
      "v",
      "p",
      "c",
      "e",
      "u",
      "o",
    ]);
  });

  it("opens a page with g then a letter", async () => {
    stubApi({});
    const router = renderApp("/", ["dashboard.view", "invoice.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    fireEvent.keyDown(document.body, { key: "g" });
    fireEvent.keyDown(document.body, { key: "i" });
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/invoices"),
    );
  });

  it("does nothing for a letter without g, a page the user may not open, or while typing", async () => {
    stubApi({});
    const router = renderApp("/", ["dashboard.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    fireEvent.keyDown(document.body, { key: "i" });
    fireEvent.keyDown(document.body, { key: "g" });
    fireEvent.keyDown(document.body, { key: "i" });
    const field = document.createElement("input");
    document.body.append(field);
    fireEvent.keyDown(field, { key: "g" });
    fireEvent.keyDown(field, { key: "d" });
    field.remove();
    expect(router.state.location.pathname).toBe("/");
  });

  it("shows the shortcut list with ?", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view", "invoice.view"]);
    await screen.findByRole("navigation", { name: "Main" });
    fireEvent.keyDown(document.body, { key: "?" });
    const dialog = await screen.findByRole("dialog", {
      name: "Keyboard shortcuts",
    });
    expect(within(dialog).getByText("Go to Invoices")).toBeDefined();
    expect(within(dialog).queryByText("Go to Vendors")).toBeNull();
  });
});

describe("environment strip", () => {
  it("is always shown for a demo organization", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view"]);
    expect((await screen.findByRole("note")).textContent).toContain(
      "Demo data",
    );
    expect(screen.queryByRole("button", { name: /dismiss|close/i })).toBeNull();
  });

  it("sits directly below the top bar", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view"]);
    const strip = await screen.findByRole("note");
    const header = document.querySelector("header");
    expect(header?.nextElementSibling).toBe(strip);
  });
});

describe("account menu", () => {
  const openMenu = async () => {
    const trigger = await screen.findByRole("button", {
      name: /^Account menu for /,
    });
    fireEvent.keyDown(trigger, { key: "Enter" });
    return screen.findByRole("menu");
  };

  it("shows the name, role and email, and opens the shortcut list", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view"]);
    const menu = await openMenu();
    expect(within(menu).getByText("Admin")).toBeDefined();
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: /Keyboard shortcuts/ }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Keyboard shortcuts" }),
    ).toBeDefined();
  });

  it("offers Profile and Sign out", async () => {
    stubApi({});
    renderApp("/", ["dashboard.view"]);
    const menu = await openMenu();
    expect(
      within(menu).getByRole("menuitem", { name: "Profile" }),
    ).toBeDefined();
    expect(
      within(menu).getByRole("menuitem", { name: "Sign out" }),
    ).toBeDefined();
  });
});
