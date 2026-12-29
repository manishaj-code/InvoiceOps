/** Adding files to a started conversation: progress and results as turns, and what is refused. */
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type {
  AssistantInvoice,
  AssistantRunResult,
  StatementOutcome,
} from "@/types/assistant";
import { buildConversation } from "./conversation";
import { stageFiles, EMPTY_STAGED } from "./file-routing";
import { mergeRuns, notShownBy, stillInChat } from "./run-edit";
import { lastInvoiceIds, type Turn } from "./turns";
import { workflow } from "./workflow-fixture";

const MISSING = "Bank statement file missing";
const NONE: StatementOutcome = {
  status: "NOT_PROVIDED",
  statementId: null,
  message: MISSING,
};
const BANK: StatementOutcome = {
  status: "IMPORTED",
  statementId: "s1",
  fileName: "bank.csv",
};

const run = (
  ids: string[],
  statement: StatementOutcome = NONE,
): AssistantRunResult => ({
  invoices: ids.map((id) => ({
    fileName: `${id}.pdf`,
    status: "STORED",
    invoiceId: id,
    warnings: [],
  })),
  invoiceIds: ids,
  statement,
});

const limits = {
  maxInvoices: 5,
  maxChatInvoices: 6,
  maxInvoiceMb: 10,
  maxStatementMb: 5,
};
const file = (name: string) => new File([new Uint8Array(10)], name);

const invoice = (id: string, openDuplicates = 0): AssistantInvoice => ({
  invoiceId: id,
  fileName: `${id}.pdf`,
  displayStatus: "NEEDS_REVIEW",
  finished: true,
  error: null,
  invoiceNumber: `INV-${id}`,
  vendorName: "Acme Supplies",
  invoiceDate: "2026-11-25",
  dueDate: null,
  paymentStatus: "UNPAID",
  currency: "USD",
  totalAmount: "450.00",
  validationStatus: "WARNING",
  issues: [],
  fields: [
    {
      fieldKey: "invoice.number",
      value: `INV-${id}`,
      rawText: null,
      confidence: null,
      reviewRequired: false,
      source: "PDF_TEXT",
      page: 1,
    },
  ],
  lines: [],
  proposal: null,
  workflow: { ...workflow(), openDuplicates },
});

describe("files added to a chat", () => {
  it("are merged without losing a usable statement", () => {
    const merged = mergeRuns(run(["a"], BANK), run(["b"]));
    expect(merged.invoiceIds).toEqual(["a", "b"]);
    expect(merged.statement).toEqual(BANK);
    const failed: StatementOutcome = {
      status: "REJECTED",
      statementId: null,
      fileName: "bad.csv",
      code: "X",
      message: "no",
    };
    expect(mergeRuns(merged, run([], failed)).statement).toEqual(BANK);
    expect(mergeRuns(run(["a"], failed), run([], BANK)).statement).toEqual(
      BANK,
    );
  });

  it("are shown by their upload only while they are still in the chat", () => {
    const now = run(["b"]);
    expect(stillInChat(run(["a", "b"], BANK), now).invoiceIds).toEqual(["b"]);
    expect(stillInChat(run(["a"], BANK), now).statement.status).toBe(
      "NOT_PROVIDED",
    );
    expect(notShownBy(now, [run(["b"])])).toBeNull();
    expect(notShownBy(run(["a", "b"]), [run(["b"])])?.invoiceIds).toEqual([
      "a",
    ]);
  });

  it("are refused beyond the chat limit or beside a second statement", () => {
    const { staged, problems } = stageFiles(
      EMPTY_STAGED,
      [file("x.pdf"), file("y.pdf"), file("more.csv")],
      limits,
      { invoiceCount: 5, statementName: "bank.csv" },
    );
    expect(staged.invoices.map((f) => f.name)).toEqual(["x.pdf"]);
    expect(staged.statement).toBeNull();
    expect(problems.join(" ")).toMatch(/up to 6 invoices/);
    expect(problems.join(" ")).toMatch(/already has the bank statement/);
  });

  it("explain a duplicate and a statement that was not imported", () => {
    const added = run(["a"], {
      status: "NEEDS_MAPPING",
      statementId: null,
      fileName: "odd.csv",
      code: "VALIDATION_FAILED",
      message: "The statement columns could not be identified.",
    });
    added.invoices[0].warnings = [
      {
        code: "DUPLICATE_UPLOAD",
        message: "Identical to an already uploaded file (old.pdf)",
        matchedInvoiceId: "z",
      },
    ];
    added.invoices[0].warnings.push({
      code: "DUPLICATE_UPLOAD",
      message: "Identical to an already uploaded file (older.pdf)",
      matchedInvoiceId: "y",
    });
    const messages = buildConversation(added, undefined, false);
    expect(
      messages.filter((message) => /possible duplicate/.test(message.text)),
    ).toHaveLength(1);
    const text = messages.map((message) => message.text).join(" ");
    expect(text).toMatch(/and 1 more/);
    expect(text).toMatch(/old\.pdf.*possible duplicate/);
    expect(text).toMatch(/odd\.csv: The statement columns/);
  });

  it("report a later statement once, on its own upload", () => {
    const results = {
      allFinished: true,
      invoices: [invoice("a")],
      reconciliation: {
        available: true,
        message: null,
        statement: { id: "s1", fileName: "bank.csv" },
        debitCount: 0,
        unassignedDebitCount: 0,
        debits: [],
      },
    };
    const text = (batch: AssistantRunResult, summarisedBelow: boolean) =>
      buildConversation(batch, results, false, {
        hasStatement: true,
        summarisedBelow,
        results,
      })
        .map((message) => message.text)
        .join(" ");
    expect(text(run(["a"]), true)).not.toMatch(/Reconciliation proposal/);
    expect(text(run(["a"]), false)).toMatch(/Reconciliation proposal/);
    expect(text(run([], BANK), false)).toMatch(/Reconciliation proposal/);
  });

  it('become what "it" means', () => {
    const turns: Turn[] = [{ id: "1", role: "upload", batch: run(["a"]) }];
    expect(lastInvoiceIds(turns)).toEqual(["a"]);
  });
});

class FakeXhr {
  static sent: FakeXhr[] = [];
  upload: { onprogress?: (event: unknown) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  status = 0;
  responseText = "";
  body?: FormData;
  open() {}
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

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  resetApp();
});

describe("assistant upload in the conversation", () => {
  function open() {
    FakeXhr.sent = [];
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    sessionStorage.setItem(
      "invoiceops.assistant.run.o1.u1",
      JSON.stringify(run(["a"])),
    );
    const asked: { message: string; context: Record<string, unknown> }[] = [];
    stubApi({
      "/assistant/limits": () => json(200, { data: limits }),
      "/assistant/results": () =>
        json(200, {
          data: {
            allFinished: true,
            invoices: [invoice("a"), invoice("b", 1)],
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
      "/assistant/chat": (init) => {
        asked.push(JSON.parse(init?.body as string) as (typeof asked)[number]);
        return json(200, {
          data: {
            cards: [{ type: "text", tone: "info", text: "Compared." }],
            intent: null,
            interpreter: { kind: "rules", notice: null },
          },
        });
      },
    });
    renderApp("/assistant", ["invoice.upload", "invoice.view"]);
    return asked;
  }

  const attach = async (...files: File[]) =>
    fireEvent.change(
      await screen.findByLabelText("Attach invoices or a bank statement"),
      { target: { files } },
    );
  const log = () => screen.getByRole("log", { name: "Questions and answers" });

  it("sends added files and answers with a turn showing what was read", async () => {
    const asked = open();
    await screen.findByText("Extracted fields and line items");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Add to chat" })).toBeNull(),
    );
    await attach(file("b.pdf"));
    fireEvent.click(await screen.findByRole("button", { name: "Add to chat" }));
    await waitFor(() => expect(FakeXhr.sent).toHaveLength(1));
    expect((FakeXhr.sent[0].body!.get("files[]") as File).name).toBe("b.pdf");
    FakeXhr.sent[0].reply(200, { data: run(["b"]) });

    expect(
      await within(log()).findByText(
        "Process 1 invoice file without a bank statement.",
      ),
    ).toBeTruthy();
    expect(
      within(log()).getByText("INV-b", { selector: "span.flex-1" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add to chat" })).toBeNull();
    // One set of buttons for the whole chat, on the newest upload.
    expect(
      screen.getAllByRole("button", { name: "Download Excel" }),
    ).toHaveLength(1);

    fireEvent.click(
      screen.getByRole("button", { name: "Compare duplicates of INV-b" }),
    );
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0].context.selectedInvoiceIds).toEqual(["b"]);
    expect(asked[0].context.invoiceIds).toEqual(["a", "b"]);
  });

  it("keeps the files when the upload fails, and accepts a drop", async () => {
    open();
    const panel = await screen.findByRole("region", { name: "AI Assistant" });
    await screen.findByText("Extracted fields and line items");
    fireEvent.drop(panel, {
      dataTransfer: { types: ["Files"], files: [file("b.pdf")] },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Add to chat" }));
    await waitFor(() => expect(FakeXhr.sent).toHaveLength(1));
    FakeXhr.sent[0].reply(400, {
      error: { code: "VALIDATION_FAILED", message: "Too many files" },
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Too many files",
    );
    expect(screen.getByRole("button", { name: "Remove b.pdf" })).toBeTruthy();
  });
});
