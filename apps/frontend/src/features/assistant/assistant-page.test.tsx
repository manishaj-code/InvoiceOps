import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type { AssistantResults } from "@/types/assistant";
import { saveFile } from "@/utils/save-file";
import { workflow } from "./workflow-fixture";

vi.mock("@/utils/save-file", () => ({ saveFile: vi.fn() }));

/** Stands in for the network: the upload is answered when the test says so. */
class FakeXhr {
  static sent: FakeXhr[] = [];
  upload: { onprogress?: (event: unknown) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  status = 0;
  responseText = "";
  url = "";
  body?: FormData;
  open(_method: string, url: string) {
    this.url = url;
  }
  setRequestHeader() {}
  send(body: FormData) {
    this.body = body;
    FakeXhr.sent.push(this);
  }
  reply(status: number, body: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.onload?.();
  }
}

const MISSING =
  "Bank statement file missing, so you need to do reconciliation manually at your end.";
const file = (name: string) => new File([new Uint8Array(10)], name);

const results = (over: Partial<AssistantResults> = {}): AssistantResults => ({
  allFinished: true,
  invoices: [
    {
      invoiceId: "i1",
      fileName: "acme.pdf",
      displayStatus: "EXTRACTED",
      finished: true,
      error: null,
      invoiceNumber: "INV-7001",
      vendorName: "Acme Supplies",
      invoiceDate: "2026-11-25",
      dueDate: null,
      paymentStatus: "UNPAID",
      currency: "USD",
      totalAmount: "450.00",
      validationStatus: "VALID",
      issues: [],
      fields: [],
      lines: [],
      proposal: null,
      workflow: workflow(),
    },
  ],
  reconciliation: {
    available: false,
    message: MISSING,
    statement: null,
    debitCount: 0,
    unassignedDebitCount: 0,
    debits: [],
  },
  ...over,
});

let resultsBody = results();
const exportCalls: string[] = [];

function open(
  capabilities: Parameters<typeof renderApp>[1] = [
    "invoice.upload",
    "invoice.view",
    "report.export",
  ],
) {
  FakeXhr.sent = [];
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  const fetchMock = stubApi({
    "/assistant/limits": () =>
      json(200, {
        data: {
          maxInvoices: 5,
          maxChatInvoices: 50,
          maxInvoiceMb: 10,
          maxStatementMb: 5,
        },
      }),
    "/assistant/results": () => json(200, { data: resultsBody }),
    "/assistant/export": () => {
      exportCalls.push("export");
      return new Response(new Blob(["xlsx"]), {
        status: 200,
        headers: {
          "Content-Disposition":
            'attachment; filename="invoiceops-assistant-2026-12-22.xlsx"',
        },
      });
    },
  });
  renderApp("/assistant", capabilities);
  return fetchMock;
}

/** Where the test profile (organization o1, user u1) keeps its run. */
const RUN_KEY = "invoiceops.assistant.run.o1.u1";

const isDisabled = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name }).disabled;

const startRunButton = async () =>
  fireEvent.click(await screen.findByRole("button", { name: "Start Run" }));

const choose = async (...files: File[]) => {
  if (!screen.queryByRole("dialog")) await startRunButton();
  fireEvent.change(
    await screen.findByLabelText("Choose invoices and bank statement"),
    {
      target: { files },
    },
  );
};

const reply = async (body: unknown) => {
  fireEvent.click(screen.getByRole("button", { name: "Start processing" }));
  await waitFor(() => expect(FakeXhr.sent).toHaveLength(1));
  FakeXhr.sent[0].reply(200, { data: body });
};

beforeEach(() => {
  resultsBody = results();
  exportCalls.length = 0;
  vi.mocked(saveFile).mockClear();
});
afterEach(() => {
  sessionStorage.clear();
  resetApp();
});

describe("AI assistant page", () => {
  it("without a bank statement says so and still offers the Excel file", async () => {
    open();
    await choose(file("acme.pdf"));
    expect(screen.getByText(/No bank statement added/)).toBeTruthy();
    await reply({
      invoices: [
        {
          fileName: "acme.pdf",
          status: "STORED",
          invoiceId: "i1",
          warnings: [],
        },
      ],
      invoiceIds: ["i1"],
      statement: {
        status: "NOT_PROVIDED",
        statementId: null,
        message: MISSING,
      },
    });

    const form = FakeXhr.sent[0].body!;
    expect((form.get("files[]") as File).name).toBe("acme.pdf");
    expect(form.get("statement")).toBeNull();

    expect(await screen.findByText(MISSING)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "acme.pdf" }).getAttribute("href"),
    ).toBe("/invoices/i1");

    fireEvent.click(screen.getByRole("button", { name: "Download Excel" }));
    await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(saveFile).mock.calls[0][1]).toBe(
      "invoiceops-assistant-2026-12-22.xlsx",
    );
    expect(exportCalls).toHaveLength(1);
  });

  it("sends the statement and shows the proposal with a way into Reconciliation", async () => {
    resultsBody = results({
      invoices: [
        {
          ...results().invoices[0],
          proposal: {
            matchClass: "EXACT_MATCH",
            bankTransactionId: "t1",
            score: 90,
            ambiguous: false,
            note: "Exact amount",
          },
        },
      ],
      reconciliation: {
        available: true,
        message: null,
        statement: { id: "s1", fileName: "bank.csv" },
        debitCount: 2,
        unassignedDebitCount: 1,
        debits: [],
      },
    });
    open();
    await choose(file("acme.pdf"), file("bank.csv"));
    await reply({
      invoices: [
        {
          fileName: "acme.pdf",
          status: "STORED",
          invoiceId: "i1",
          warnings: [],
        },
      ],
      invoiceIds: ["i1"],
      statement: {
        status: "IMPORTED",
        statementId: "s1",
        fileName: "bank.csv",
      },
    });

    expect((FakeXhr.sent[0].body!.get("statement") as File).name).toBe(
      "bank.csv",
    );
    expect(await screen.findByText("Exact match")).toBeTruthy();
    expect(screen.getByText(/nothing was confirmed or paid/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Open in Reconciliation" })
        .getAttribute("href"),
    ).toBe("/reconciliation/s1");
    expect(screen.queryByText(MISSING)).toBeNull();
  });

  it("keeps the download off until every invoice has finished", async () => {
    resultsBody = results({
      allFinished: false,
      invoices: [{ ...results().invoices[0], finished: false }],
    });
    open();
    await choose(file("acme.pdf"));
    await reply({
      invoices: [
        {
          fileName: "acme.pdf",
          status: "STORED",
          invoiceId: "i1",
          warnings: [],
        },
      ],
      invoiceIds: ["i1"],
      statement: {
        status: "NOT_PROVIDED",
        statementId: null,
        message: MISSING,
      },
    });
    expect(
      await screen.findByText("Extracting invoices: 0 of 1 done…"),
    ).toBeTruthy();
    expect(isDisabled("Download Excel")).toBe(true);
  });

  it("refuses an Excel statement before sending anything, and lets a file be removed", async () => {
    open();
    await choose(file("bank.xlsx"), file("acme.pdf"));
    // The hint shows the limits the server reported, not numbers fixed in the page.
    expect(screen.getByText(/10 MB each, 5 at a time/)).toBeTruthy();
    expect(screen.getByText(/one CSV, up to 5 MB/)).toBeTruthy();
    expect(
      await screen.findByText(/Excel statements are not supported yet/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove acme.pdf" }));
    expect(isDisabled("Start processing")).toBe(true);
    expect(FakeXhr.sent).toHaveLength(0);
  });

  it("shows the API error when the run cannot start, and lets the user try again", async () => {
    open();
    await choose(file("acme.pdf"));
    fireEvent.click(screen.getByRole("button", { name: "Start processing" }));
    await waitFor(() => expect(FakeXhr.sent).toHaveLength(1));
    FakeXhr.sent[0].reply(403, {
      error: {
        code: "FORBIDDEN",
        message: "Your role cannot import a bank statement",
      },
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Your role cannot import a bank statement",
    );
    expect(isDisabled("Start processing")).toBe(false);
  });

  it("restores the run after a refresh and starts fresh on request", async () => {
    sessionStorage.setItem(
      RUN_KEY,
      JSON.stringify({
        invoices: [
          {
            fileName: "acme.pdf",
            status: "STORED",
            invoiceId: "i1",
            warnings: [],
          },
        ],
        invoiceIds: ["i1"],
        statement: {
          status: "NOT_PROVIDED",
          statementId: null,
          message: MISSING,
        },
      }),
    );
    open();
    expect(await screen.findByText(MISSING)).toBeTruthy();
    await choose(file("beta.pdf"));
    // Nothing is thrown away until the new files are in.
    expect(sessionStorage.getItem(RUN_KEY)).toContain("acme.pdf");
    await reply({
      invoices: [
        {
          fileName: "beta.pdf",
          status: "STORED",
          invoiceId: "i2",
          warnings: [],
        },
      ],
      invoiceIds: ["i2"],
      statement: {
        status: "NOT_PROVIDED",
        statementId: null,
        message: MISSING,
      },
    });
    await waitFor(() =>
      expect(sessionStorage.getItem(RUN_KEY)).not.toContain("acme.pdf"),
    );
    expect(sessionStorage.getItem(RUN_KEY)).toContain("beta.pdf");
  });
  it("does not restore a run that belongs to another organization", async () => {
    sessionStorage.setItem(
      "invoiceops.assistant.run.other-org.u1",
      JSON.stringify({
        invoices: [
          {
            fileName: "secret.pdf",
            status: "STORED",
            invoiceId: "x1",
            warnings: [],
          },
        ],
        invoiceIds: ["x1"],
        statement: {
          status: "NOT_PROVIDED",
          statementId: null,
          message: MISSING,
        },
      }),
    );
    open();
    await startRunButton();
    expect(
      await screen.findByLabelText("Choose invoices and bank statement"),
    ).toBeTruthy();
    expect(screen.queryByText(MISSING)).toBeNull();
    expect(screen.queryByText(/secret\.pdf/)).toBeNull();
  });

  it("is hidden from roles that cannot upload", async () => {
    open(["dashboard.view", "invoice.view"]);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(
      "Access denied",
    );
    expect(screen.queryByRole("link", { name: "AI Assistant" })).toBeNull();
  });
});
