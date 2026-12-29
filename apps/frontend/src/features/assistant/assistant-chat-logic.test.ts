import { afterEach, describe, expect, it } from "vitest";
import type { AssistantResults, AssistantRunResult } from "@/types/assistant";
import type { ChatCard } from "@/types/assistant-chat";
import { loadTurns, saveTurns } from "./chat-storage";
import { fileRows } from "./file-rows";
import {
  STATEMENT_MISSING_MESSAGE,
  withoutInvoice,
  withoutStatement,
} from "./run-edit";
import {
  cardSummary,
  HISTORY_TURNS,
  historyOf,
  MAX_TURN_CHARS,
  MAX_TURNS,
  type Turn,
} from "./turns";
import { workflow } from "./workflow-fixture";

const OWNER = { organizationId: "org-a", userId: "user-a" };
afterEach(() => sessionStorage.clear());

const user = (id: number, text = `question ${id}`): Turn => ({
  id: `u${id}`,
  role: "user",
  text,
});
const assistant = (id: number, cards: ChatCard[]): Turn => ({
  id: `a${id}`,
  role: "assistant",
  cards,
  reader: "rules",
});
const text = (value: string): ChatCard => ({
  type: "text",
  tone: "info",
  text: value,
});

describe("what is sent back as history", () => {
  it("sends the last few turns, oldest first, as text", () => {
    const turns: Turn[] = [];
    for (let i = 0; i < 6; i++)
      turns.push(user(i), assistant(i, [text(`answer ${i}`)]));
    const history = historyOf(turns);
    expect(history).toHaveLength(HISTORY_TURNS);
    expect(history[0]).toEqual({ role: "user", text: "question 3" });
    expect(history.at(-1)).toEqual({ role: "assistant", text: "answer 5" });
  });

  it("clips long text to what the API accepts", () => {
    const [turn] = historyOf([user(1, "x".repeat(2000))]);
    expect(turn.text).toHaveLength(MAX_TURN_CHARS);
  });

  it("stands a card in for its text, and never sends invoice rows", () => {
    const cards: ChatCard[] = [
      {
        type: "upload_status",
        scope: "current_upload",
        allFinished: true,
        invoices: [
          {
            invoiceId: "i1",
            fileName: "confidential.pdf",
            displayStatus: "APPROVED",
            finished: true,
            error: null,
            invoiceNumber: "INV-1",
            vendorName: "Acme",
            currency: "USD",
            totalAmount: "100.00",
            issueCount: 0,
          },
        ],
        statement: null,
        reconciliation: {
          available: false,
          message: null,
          debitCount: 0,
          unassignedDebitCount: 0,
        },
      },
    ];
    expect(cardSummary(cards[0])).toBe("Status of 1 uploaded invoice file");
    const [turn] = historyOf([assistant(1, cards)]);
    expect(turn.text).not.toContain("confidential");
    expect(turn.text).not.toContain("INV-1");
  });

  it("summarises every card type", () => {
    expect(
      cardSummary({ type: "help", title: "You can ask me", questions: ["a"] }),
    ).toBe("You can ask me");
    expect(
      cardSummary({
        type: "definition",
        term: "t",
        title: "Match rate",
        definition: "D",
        notes: [],
      }),
    ).toBe("Match rate: D");
    expect(
      cardSummary({ type: "download", ready: true, message: "Ready." }),
    ).toBe("Ready.");
    expect(
      cardSummary({ type: "clarification", question: "Which?", choices: [] }),
    ).toBe("Which?");
  });
});

describe("chat storage", () => {
  it("keeps the chat for one organization and user only", () => {
    const turns = [user(1), assistant(1, [text("hello")])];
    saveTurns(OWNER, turns);
    expect(loadTurns(OWNER)).toEqual(turns);
    expect(loadTurns({ ...OWNER, organizationId: "org-b" })).toEqual([]);
    expect(loadTurns({ ...OWNER, userId: "user-b" })).toEqual([]);
  });

  it("removes the stored chat when it is cleared", () => {
    saveTurns(OWNER, [user(1)]);
    saveTurns(OWNER, []);
    expect(sessionStorage.length).toBe(0);
  });

  it("keeps only the newest turns", () => {
    saveTurns(
      OWNER,
      Array.from({ length: MAX_TURNS + 5 }, (_, i) => user(i)),
    );
    const stored = loadTurns(OWNER);
    expect(stored).toHaveLength(MAX_TURNS);
    expect(stored.at(-1)).toEqual(user(MAX_TURNS + 4));
  });

  it.each([
    ["not json", "not json"],
    ["not a list", '{"id":"x"}'],
    ["a turn without a role", '[{"id":"x","text":"hi"}]'],
    ["an assistant turn without cards", '[{"id":"x","role":"assistant"}]'],
    [
      "a card without a type",
      '[{"id":"x","role":"assistant","cards":[{}],"reader":null}]',
    ],
  ])("ignores damaged data: %s", (_name, stored) => {
    sessionStorage.setItem("invoiceops.assistant.chat.org-a.user-a", stored);
    expect(loadTurns(OWNER)).toEqual([]);
  });
});

const run = (over: Partial<AssistantRunResult> = {}): AssistantRunResult => ({
  invoices: [
    { fileName: "a.pdf", status: "STORED", invoiceId: "i1", warnings: [] },
    { fileName: "b.pdf", status: "STORED", invoiceId: "i2", warnings: [] },
  ],
  invoiceIds: ["i1", "i2"],
  statement: { status: "NOT_PROVIDED", statementId: null, message: "x" },
  ...over,
});

describe("taking a file out of the chat", () => {
  it("drops one invoice and keeps the others", () => {
    const next = withoutInvoice(run(), "i1");
    expect(next?.invoiceIds).toEqual(["i2"]);
    expect(next?.invoices.map((file) => file.fileName)).toEqual(["b.pdf"]);
  });

  it("leaves a rejected file alone, because it has no record to drop", () => {
    const rejected = run({
      invoices: [
        {
          fileName: "bad.pdf",
          status: "REJECTED",
          invoiceId: null,
          warnings: [],
        },
        { fileName: "a.pdf", status: "STORED", invoiceId: "i1", warnings: [] },
      ],
      invoiceIds: ["i1"],
    });
    expect(
      withoutInvoice(rejected, "i1")?.invoices.map((file) => file.fileName),
    ).toEqual(["bad.pdf"]);
  });

  it("returns to the upload when nothing is left", () => {
    const single = run({
      invoices: [
        { fileName: "a.pdf", status: "STORED", invoiceId: "i1", warnings: [] },
      ],
      invoiceIds: ["i1"],
    });
    expect(withoutInvoice(single, "i1")).toBeNull();
  });

  it("keeps a run that still has a statement, and says there is none after it is removed", () => {
    const single = run({
      invoices: [
        { fileName: "a.pdf", status: "STORED", invoiceId: "i1", warnings: [] },
      ],
      invoiceIds: ["i1"],
      statement: {
        status: "IMPORTED",
        statementId: "s1",
        fileName: "bank.csv",
      },
    });
    expect(withoutInvoice(single, "i1")).not.toBeNull();
    expect(withoutStatement(single).statement).toEqual({
      status: "NOT_PROVIDED",
      statementId: null,
      message: STATEMENT_MISSING_MESSAGE,
    });
  });
});

const results = (
  over: Partial<AssistantResults["invoices"][number]> = {},
): AssistantResults => ({
  allFinished: true,
  invoices: [
    {
      invoiceId: "i1",
      fileName: "a.pdf",
      displayStatus: "NEEDS_REVIEW",
      finished: true,
      error: null,
      invoiceNumber: null,
      vendorName: null,
      invoiceDate: null,
      dueDate: null,
      paymentStatus: "UNPAID",
      currency: null,
      totalAmount: null,
      validationStatus: null,
      issues: [],
      fields: [],
      lines: [],
      proposal: null,
      workflow: workflow(),
      ...over,
    },
  ],
  reconciliation: {
    available: false,
    message: null,
    statement: null,
    debitCount: 0,
    unassignedDebitCount: 0,
    debits: [],
  },
});

describe("file rows", () => {
  const one = run({
    invoices: [
      { fileName: "a.pdf", status: "STORED", invoiceId: "i1", warnings: [] },
    ],
    invoiceIds: ["i1"],
  });

  it("shows a queued file until the results arrive", () => {
    expect(fileRows(one, undefined)[0]).toMatchObject({
      status: "QUEUED",
      previewable: false,
      removable: true,
    });
  });

  it("lets a finished file be previewed and a failed one show its reason", () => {
    expect(fileRows(one, results())[0]).toMatchObject({
      status: "NEEDS_REVIEW",
      previewable: true,
    });
    expect(
      fileRows(
        one,
        results({ error: "The file could not be read", finished: true }),
      )[0],
    ).toMatchObject({
      status: "FAILED",
      note: "The file could not be read",
      previewable: false,
    });
  });

  it("does not offer to preview a file that is still processing", () => {
    expect(fileRows(one, results({ finished: false }))[0].previewable).toBe(
      false,
    );
  });

  it("marks a rejected file as not accepted with the server reason, and gives it no actions", () => {
    const rejected = run({
      invoices: [
        {
          fileName: "bad.pdf",
          status: "REJECTED",
          invoiceId: null,
          warnings: [],
          error: { code: "X", message: "Only PDF, JPG and PNG are accepted" },
        },
      ],
      invoiceIds: [],
    });
    expect(fileRows(rejected, undefined)[0]).toMatchObject({
      label: "Not accepted",
      note: "Only PDF, JPG and PNG are accepted",
      invoiceId: null,
      removable: false,
      previewable: false,
    });
  });

  it("describes the bank statement by what happened to it", () => {
    const withStatement = (statement: AssistantRunResult["statement"]) =>
      fileRows({ ...one, statement }, undefined).at(-1);
    expect(
      withStatement({
        status: "IMPORTED",
        statementId: "s",
        fileName: "b.csv",
      }),
    ).toMatchObject({
      kind: "Bank statement",
      label: "Imported",
    });
    expect(
      withStatement({
        status: "ALREADY_IMPORTED",
        statementId: "s",
        fileName: "b.csv",
      }),
    ).toMatchObject({ label: "Already imported" });
    expect(
      withStatement({
        status: "NEEDS_MAPPING",
        statementId: null,
        fileName: "b.csv",
        code: "C",
        message: "The columns need to be matched",
      }),
    ).toMatchObject({
      label: "Not imported",
      note: "The columns need to be matched",
    });
    expect(fileRows(one, undefined)).toHaveLength(1); // no statement, no row
  });
});
