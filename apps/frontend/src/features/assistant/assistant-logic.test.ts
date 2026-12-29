import { describe, expect, it } from "vitest";
import type {
  AssistantInvoice,
  AssistantResults,
  AssistantRunResult,
} from "@/types/assistant";
import { buildConversation } from "./conversation";
import { EMPTY_STAGED, stageFiles } from "./file-routing";
import { loadRun, saveRun } from "./run-storage";
import { workflow } from "./workflow-fixture";

const limits = { maxInvoiceMb: 1, maxInvoices: 2, maxChatInvoices: 50, maxStatementMb: 5 };
const file = (name: string, size = 10) =>
  new File([new Uint8Array(size)], name);

describe("stageFiles", () => {
  it("sorts invoices and the CSV statement", () => {
    const { staged, problems } = stageFiles(
      EMPTY_STAGED,
      [file("a.pdf"), file("bank.csv")],
      limits,
    );
    expect(staged.invoices.map((f) => f.name)).toEqual(["a.pdf"]);
    expect(staged.statement?.name).toBe("bank.csv");
    expect(problems).toEqual([]);
  });

  it("says why Excel, PDF-sized and surplus files were left out", () => {
    const first = stageFiles(
      EMPTY_STAGED,
      [
        file("bank.xlsx"),
        file("notes.txt"),
        file("big.pdf", 2 * 1024 * 1024),
        file("a.pdf"),
        file("b.pdf"),
        file("c.pdf"),
      ],
      limits,
    );
    expect(first.staged.invoices.map((f) => f.name)).toEqual([
      "a.pdf",
      "b.pdf",
    ]);
    expect(first.problems).toEqual([
      "bank.xlsx: Excel statements are not supported yet. Export the statement as CSV",
      "notes.txt: Only PDF, JPG, JPEG and PNG files are accepted",
      "big.pdf: The file is larger than 1 MB",
      "c.pdf: up to 2 invoices per run",
    ]);
  });

  it("keeps one statement and does not add the same invoice twice", () => {
    const one = stageFiles(
      EMPTY_STAGED,
      [file("a.pdf"), file("one.csv")],
      limits,
    ).staged;
    const two = stageFiles(one, [file("a.pdf"), file("two.csv")], limits);
    expect(two.staged.invoices).toHaveLength(1);
    expect(two.staged.statement?.name).toBe("one.csv");
    expect(two.problems).toEqual([
      "two.csv: only one bank statement can be used per run",
    ]);
  });

  it("refuses an empty statement and one over the size limit", () => {
    const { staged, problems } = stageFiles(
      EMPTY_STAGED,
      [file("empty.csv", 0), file("huge.csv", 6 * 1024 * 1024)],
      limits,
    );
    expect(staged.statement).toBeNull();
    expect(problems).toHaveLength(2);
  });
});

const OWNER = { organizationId: "org-a", userId: "user-a" };
const MISSING =
  "Bank statement file missing, so you need to do reconciliation manually at your end.";

const run = (
  statement: AssistantRunResult["statement"],
): AssistantRunResult => ({
  invoices: [
    { fileName: "a.pdf", status: "STORED", invoiceId: "i1", warnings: [] },
    {
      fileName: "b.pdf",
      status: "REJECTED",
      invoiceId: null,
      warnings: [],
      error: { code: "X", message: "Not a PDF" },
    },
  ],
  invoiceIds: ["i1"],
  statement,
});

const invoice = (over: Partial<AssistantInvoice> = {}): AssistantInvoice => ({
  invoiceId: "i1",
  fileName: "a.pdf",
  displayStatus: "EXTRACTED",
  finished: true,
  error: null,
  invoiceNumber: "INV-1",
  vendorName: "Acme",
  invoiceDate: null,
  dueDate: null,
  paymentStatus: "UNPAID",
  currency: "USD",
  totalAmount: "10.00",
  validationStatus: null,
  issues: [],
  fields: [],
  lines: [],
  proposal: null,
  workflow: workflow(),
  ...over,
});

const results = (over: Partial<AssistantResults> = {}): AssistantResults => ({
  allFinished: true,
  invoices: [invoice()],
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

const texts = (messages: ReturnType<typeof buildConversation>) =>
  messages.map((m) => m.text);

describe("buildConversation", () => {
  const none = {
    status: "NOT_PROVIDED",
    statementId: null,
    message: MISSING,
  } as const;

  it("reports a rejected file and shows progress while extracting", () => {
    const messages = buildConversation(
      run(none),
      results({ allFinished: false, invoices: [invoice({ finished: false })] }),
      false,
    );
    expect(texts(messages)).toEqual([
      "Process 2 invoice files without a bank statement.",
      "b.pdf was not accepted: Not a PDF.",
      "Extracting invoices: 0 of 1 done…",
    ]);
  });

  it("gives the missing-statement message and still points to the Excel file", () => {
    const messages = buildConversation(run(none), results(), false);
    expect(messages.at(-1)).toMatchObject({ tone: "warning", text: MISSING });
    expect(messages.at(-2)?.text).toBe(
      "Extraction finished: 1 invoice extracted.",
    );
  });

  it('does not call a statement that could not be used "missing"', () => {
    const messages = buildConversation(
      run({
        status: "NEEDS_MAPPING",
        statementId: null,
        fileName: "bank.csv",
        code: "VALIDATION_FAILED",
        message: "Choose the columns",
      }),
      results(),
      false,
    );
    expect(texts(messages)).toContain("bank.csv: Choose the columns");
    expect(messages.at(-1)?.text).toMatch(
      /skipped because the bank statement could not be used/,
    );
    expect(texts(messages).join(" ")).not.toContain("file missing");
  });

  it("summarises proposals as proposals only, and counts failures and reviews", () => {
    const proposal = (matchClass: "EXACT_MATCH" | "UNMATCHED") => ({
      matchClass,
      bankTransactionId: null,
      score: null,
      ambiguous: false,
      note: "",
    });
    const messages = buildConversation(
      run({ status: "IMPORTED", statementId: "s1", fileName: "bank.csv" }),
      results({
        invoices: [
          invoice({ invoiceId: "a", proposal: proposal("EXACT_MATCH") }),
          invoice({
            invoiceId: "b",
            displayStatus: "NEEDS_REVIEW",
            proposal: proposal("UNMATCHED"),
          }),
          invoice({
            invoiceId: "c",
            displayStatus: "FAILED",
            error: "Unreadable",
          }),
        ],
        reconciliation: {
          available: true,
          message: null,
          statement: { id: "s1", fileName: "bank.csv" },
          debitCount: 3,
          unassignedDebitCount: 2,
          debits: [],
        },
      }),
      false,
    );
    expect(texts(messages)).toContain(
      "Extraction finished: 2 invoices extracted, 1 needs review, 1 failed.",
    );
    const summary = messages.at(-1)!.text;
    expect(summary).toContain("1 exact");
    expect(summary).toContain("1 with no match");
    expect(summary).toContain("nothing was confirmed or paid");
  });

  it("says so when nothing could be started or the progress cannot be loaded", () => {
    const nothing = { ...run(none), invoiceIds: [] };
    expect(buildConversation(nothing, undefined, false).at(-1)?.text).toMatch(
      /No invoice could be started/,
    );
    expect(buildConversation(run(none), undefined, true).at(-1)?.tone).toBe(
      "danger",
    );
  });
});

describe("run storage", () => {
  it("keeps a run for the tab and ignores damaged data", () => {
    const stored = run({
      status: "NOT_PROVIDED",
      statementId: null,
      message: MISSING,
    });
    saveRun(OWNER, stored);
    expect(loadRun(OWNER)).toEqual(stored);
    sessionStorage.setItem(
      `invoiceops.assistant.run.${OWNER.organizationId}.${OWNER.userId}`,
      '{"invoiceIds":"x"}',
    );
    expect(loadRun(OWNER)).toBeNull();
    sessionStorage.setItem(
      `invoiceops.assistant.run.${OWNER.organizationId}.${OWNER.userId}`,
      "not json",
    );
    expect(loadRun(OWNER)).toBeNull();
    saveRun(OWNER, null);
    expect(loadRun(OWNER)).toBeNull();
  });

  it("never shows one organization or user the run of another", () => {
    const stored = run({
      status: "NOT_PROVIDED",
      statementId: null,
      message: MISSING,
    });
    saveRun(OWNER, stored);
    expect(loadRun({ ...OWNER, organizationId: "org-b" })).toBeNull();
    expect(loadRun({ ...OWNER, userId: "user-b" })).toBeNull();
    expect(loadRun(OWNER)).toEqual(stored);
    saveRun(OWNER, null);
  });

  it("drops a run saved under the old shared key", () => {
    const legacy = run({
      status: "NOT_PROVIDED",
      statementId: null,
      message: MISSING,
    });
    sessionStorage.setItem("invoiceops.assistant.run", JSON.stringify(legacy));
    expect(loadRun(OWNER)).toBeNull();
    expect(sessionStorage.getItem("invoiceops.assistant.run")).toBeNull();
  });
});
