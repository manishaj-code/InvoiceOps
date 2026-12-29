import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type { AssistantInvoice, AssistantResults } from "@/types/assistant";
import type { ChatCard, ChatReply, Reader } from "@/types/assistant-chat";
import { saveFile } from "@/utils/save-file";
import { workflow } from "./workflow-fixture";

vi.mock("@/utils/save-file", () => ({ saveFile: vi.fn() }));

const RUN_KEY = "invoiceops.assistant.run.o1.u1";
const CHAT_KEY = "invoiceops.assistant.chat.o1.u1";
const MISSING =
  "Bank statement file missing, so you need to do reconciliation manually at your end.";

const invoice = (id: string, fileName: string): AssistantInvoice => ({
  invoiceId: id,
  fileName,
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
  issues: [
    {
      code: "TOTAL_MISMATCH",
      severity: "WARNING",
      message: "Tax total differs by 5.00",
    },
  ],
  fields: [],
  lines: [],
  proposal: null,
  workflow: workflow(),
});

const results = (...invoices: AssistantInvoice[]): AssistantResults => ({
  allFinished: true,
  invoices,
  reconciliation: {
    available: false,
    message: MISSING,
    statement: null,
    debitCount: 0,
    unassignedDebitCount: 0,
    debits: [],
  },
});

const seedRun = (...files: [string, string][]) =>
  sessionStorage.setItem(
    RUN_KEY,
    JSON.stringify({
      invoices: files.map(([invoiceId, fileName]) => ({
        fileName,
        status: "STORED",
        invoiceId,
        warnings: [],
      })),
      invoiceIds: files.map(([id]) => id),
      statement: {
        status: "NOT_PROVIDED",
        statementId: null,
        message: MISSING,
      },
    }),
  );

const answer = (
  cards: ChatCard[],
  kind: Reader = "rules",
  notice: string | null = null,
) =>
  ({ cards, intent: null, interpreter: { kind, notice } }) satisfies ChatReply;

const definition: ChatCard = {
  type: "definition",
  term: "paid_vs_reconciled",
  title: "Paid versus reconciled",
  definition:
    "Paid means a payment is recorded. Reconciled means it matches a bank transaction.",
  notes: ["Recording a payment does not send money."],
};

interface Harness {
  chatBodies: Array<{
    message: string;
    context: {
      invoiceIds?: string[];
      statementId?: string;
      history: unknown[];
    };
  }>;
  fetchMock: ReturnType<typeof stubApi>;
  nextAnswer: () => Response;
}

let invoices = results(invoice("i1", "acme.pdf"));
let interpreter: Reader = "rules";
const harness: Harness = {
  chatBodies: [],
  fetchMock: undefined as unknown as ReturnType<typeof stubApi>,
  nextAnswer: () => json(200, { data: answer([definition]) }),
};

function open(
  capabilities: Parameters<typeof renderApp>[1] = [
    "invoice.upload",
    "invoice.view",
  ],
) {
  harness.fetchMock = stubApi({
    "/assistant/limits": () =>
      json(200, {
        data: { maxInvoices: 5, maxInvoiceMb: 10, maxStatementMb: 5 },
      }),
    "/assistant/results": () => json(200, { data: invoices }),
    "/assistant/history": () => json(200, { data: { deleted: 2 } }),
    "/assistant/suggestions": () =>
      json(200, {
        data: {
          questions: ["What is the status of my files?", "What can you do?"],
          interpreter,
        },
      }),
    "/assistant/chat": (init) => {
      harness.chatBodies.push(
        JSON.parse(init?.body as string) as Harness["chatBodies"][number],
      );
      return harness.nextAnswer();
    },
    "/assistant/export": () =>
      new Response(new Blob(["xlsx"]), { status: 200 }),
  });
  renderApp("/assistant", capabilities);
}

const urlOf = (input: RequestInfo | URL) =>
  input instanceof Request ? input.url : input.toString();

const ask = async (text: string) => {
  fireEvent.change(await screen.findByLabelText("Ask the assistant"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
};
const answers = () =>
  screen.getByRole("log", { name: "Questions and answers" });

beforeEach(() => {
  invoices = results(invoice("i1", "acme.pdf"));
  interpreter = "rules";
  harness.chatBodies = [];
  harness.nextAnswer = () => json(200, { data: answer([definition]) });
  vi.mocked(saveFile).mockClear();
});
afterEach(() => {
  // Unmount first: an answer still in flight must not be saved after the storage is cleared.
  cleanup();
  sessionStorage.clear();
  resetApp();
});

async function openFiles() {
  fireEvent.click(
    await screen.findByRole("button", { name: "View details: Upload Invoice" }),
  );
  return screen.findByRole("list", { name: "Uploaded files" });
}

describe("AI assistant conversation", () => {
  it("answers from the server, sends the upload as context, and keeps the turns for follow-ups", async () => {
    seedRun(["i1", "acme.pdf"]);
    open();
    await ask("Explain the difference between paid and reconciled");
    expect(
      await within(answers()).findByText("Paid versus reconciled"),
    ).toBeTruthy();
    expect(harness.chatBodies[0]).toEqual({
      message: "Explain the difference between paid and reconciled",
      context: { invoiceIds: ["i1"], history: [] },
    });

    await ask("And what about the match rate?");
    await waitFor(() =>
      expect(
        within(answers()).getAllByText("Paid versus reconciled"),
      ).toHaveLength(2),
    );
    expect(harness.chatBodies[1].context.history).toEqual([
      {
        role: "user",
        text: "Explain the difference between paid and reconciled",
      },
      expect.objectContaining({ role: "assistant" }),
    ]);
  });

  it("can be asked before anything is uploaded, with no upload sent", async () => {
    open();
    await ask("What can you do?");
    await waitFor(() => expect(harness.chatBodies).toHaveLength(1));
    expect(harness.chatBodies[0].context).toEqual({ history: [] });
  });

  it.each(["rules", "bedrock"] as const)(
    "says how a question was read in %s mode",
    async (kind) => {
      interpreter = kind;
      open();
      harness.nextAnswer = () =>
        json(200, { data: answer([definition], kind) });
      await ask("How is the match rate calculated?");
      expect(
        await within(answers()).findByText(
          kind === "rules"
            ? "Question read by the built-in rules"
            : "Question read by the language model",
        ),
      ).toBeTruthy();
    },
  );

  it("shows the quick questions", async () => {
    seedRun(["i1", "acme.pdf"], ["i2", "beta.pdf"]);
    open();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "What is the status of my files?",
      }),
    );
    await waitFor(() => expect(harness.chatBodies).toHaveLength(1));
    expect(harness.chatBodies[0].message).toBe(
      "What is the status of my files?",
    );
  });

  it("turns a clarification or help card into one-click questions", async () => {
    seedRun(["i1", "acme.pdf"]);
    harness.nextAnswer = () =>
      json(200, {
        data: answer([
          {
            type: "clarification",
            question: "Which term should I explain?",
            choices: ["How is overdue defined?"],
          },
        ]),
      });
    open();
    await ask("explain something");
    fireEvent.click(
      await within(answers()).findByRole("button", {
        name: "How is overdue defined?",
      }),
    );
    await waitFor(() => expect(harness.chatBodies).toHaveLength(2));
    expect(harness.chatBodies[1].message).toBe("How is overdue defined?");
  });

  it("shows a notice when the model could not be used, and a message when the question fails", async () => {
    seedRun(["i1", "acme.pdf"]);
    harness.nextAnswer = () =>
      json(200, {
        data: answer(
          [
            {
              type: "text",
              tone: "warning",
              text: "The language model could not be reached.",
            },
            definition,
          ],
          "rules",
          "The language model could not be reached.",
        ),
      });
    open();
    await ask("How is the match rate calculated?");
    expect(
      await within(answers()).findByText(
        "The language model could not be reached.",
      ),
    ).toBeTruthy();

    harness.nextAnswer = () =>
      json(404, { error: { code: "NOT_FOUND", message: "Invoice not found" } });
    await ask("What is the status of my files?");
    expect(
      await within(answers()).findByText(/I could not answer that: /),
    ).toBeTruthy();
    // The input stays usable after a failure.
    expect(
      screen.getByLabelText<HTMLInputElement>("Ask the assistant").disabled,
    ).toBe(false);
  });

  it("asks once while an answer is pending", async () => {
    seedRun(["i1", "acme.pdf"]);
    let release: (response: Response) => void = () => undefined;
    harness.nextAnswer = () => {
      throw new Error("replaced below");
    };
    open();
    const pending = new Promise<Response>((resolve) => (release = resolve));
    const original = harness.fetchMock.getMockImplementation()!;
    harness.fetchMock.mockImplementation((input, init) =>
      urlOf(input).includes("/assistant/chat")
        ? pending
        : original(input, init),
    );
    await ask("How is overdue defined?");
    expect(await screen.findByText("Working on it…")).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "What can you do?" }));
    release(json(200, { data: answer([definition]) }));
    await waitFor(() =>
      expect(screen.queryByText("Working on it…")).toBeNull(),
    );
    const asked = harness.fetchMock.mock.calls.filter(([url]) =>
      urlOf(url).includes("/assistant/chat"),
    );
    expect(asked).toHaveLength(1);
  });

  it("offers the Excel download from a card only when extraction has finished", async () => {
    seedRun(["i1", "acme.pdf"]);
    harness.nextAnswer = () =>
      json(200, {
        data: answer([
          {
            type: "download",
            ready: true,
            message: "The Excel file is ready.",
          },
        ]),
      });
    open();
    await ask("Download the Excel file");
    const inChat = within(
      await within(answers())
        .findByText("The Excel file is ready.")
        .then(() => answers()),
    );
    fireEvent.click(inChat.getByRole("button", { name: "Download Excel" }));
    await waitFor(() => expect(saveFile).toHaveBeenCalled());

    harness.nextAnswer = () =>
      json(200, {
        data: answer([
          {
            type: "download",
            ready: false,
            message: "Extraction is still running.",
          },
        ]),
      });
    await ask("Download again");
    await within(answers()).findByText("Extraction is still running.");
    const buttons = within(answers()).getAllByRole("button", {
      name: "Download Excel",
    });
    expect((buttons.at(-1) as HTMLButtonElement).disabled).toBe(true);
  });

  it("clears the chat and its saved history: the files and the run stay", async () => {
    seedRun(["i1", "acme.pdf"]);
    open();
    await ask("How is the match rate calculated?");
    await within(answers()).findByText("Paid versus reconciled");
    expect(sessionStorage.getItem(CHAT_KEY)).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Clear chat/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Clear chat and history" }),
    );
    await waitFor(() =>
      expect(
        within(answers()).queryByText("Paid versus reconciled"),
      ).toBeNull(),
    );
    expect(sessionStorage.getItem(CHAT_KEY)).toBeNull();
    expect(sessionStorage.getItem(RUN_KEY)).not.toBeNull();
    expect((await openFiles()).textContent).toContain("acme.pdf");
    // Only the saved questions are deleted, nothing else.
    const deletes = harness.fetchMock.mock.calls.filter(
      ([, init]) => init?.method === "DELETE",
    );
    expect(deletes).toHaveLength(1);
    const target = deletes[0][0];
    const url =
      typeof target === "string"
        ? target
        : target instanceof URL
          ? target.href
          : target.url;
    expect(url).toMatch(/\/assistant\/history$/);
  });

  it("restores the chat after a refresh, and not for another user", async () => {
    sessionStorage.setItem(
      CHAT_KEY,
      JSON.stringify([
        { id: "t1", role: "user", text: "Earlier question" },
        { id: "t2", role: "assistant", cards: [definition], reader: "rules" },
      ]),
    );
    sessionStorage.setItem(
      "invoiceops.assistant.chat.other-org.u1",
      JSON.stringify([
        { id: "x", role: "user", text: "Someone else asked this" },
      ]),
    );
    open();
    await screen.findByRole("log", { name: "Questions and answers" });
    expect(await within(answers()).findByText("Earlier question")).toBeTruthy();
    expect(screen.queryByText("Someone else asked this")).toBeNull();
  });
});

describe("AI assistant documents", () => {
  it("shows each file with its status, and removes one from the chat without deleting it", async () => {
    seedRun(["i1", "acme.pdf"], ["i2", "beta.pdf"]);
    invoices = results(invoice("i1", "acme.pdf"), invoice("i2", "beta.pdf"));
    open();
    const files = await openFiles();
    expect(within(files).getAllByRole("listitem")).toHaveLength(2);
    expect(await within(files).findAllByText("Needs review")).toHaveLength(2);

    fireEvent.click(
      within(files).getByRole("button", { name: "Remove from chat acme.pdf" }),
    );
    await waitFor(() => expect(files.textContent).not.toContain("acme.pdf"));
    expect(files.textContent).toContain("beta.pdf");
    expect(
      harness.fetchMock.mock.calls.some(
        ([, init]) => init?.method === "DELETE",
      ),
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await ask("What is the status of my files?");
    await waitFor(() => expect(harness.chatBodies).toHaveLength(1));
    expect(harness.chatBodies[0].context.invoiceIds).toEqual(["i2"]);
    const stored = JSON.parse(sessionStorage.getItem(RUN_KEY) ?? "{}") as {
      invoiceIds?: string[];
    };
    expect(stored.invoiceIds).toEqual(["i2"]);
  });

  it("opens the extracted details of a processed invoice, with a link to the record", async () => {
    seedRun(["i1", "acme.pdf"]);
    open();
    await openFiles();
    fireEvent.click(screen.getByRole("button", { name: /Preview/ }));
    const sheet = await screen.findByRole("dialog");
    expect(
      within(sheet).getByText("Extracted details", {
        selector: '[role="tab"]',
      }),
    ).toBeTruthy();
    expect(
      within(sheet.querySelector("dl") as HTMLElement).getByText("INV-i1"),
    ).toBeTruthy();
    expect(within(sheet).getByText("Acme Supplies")).toBeTruthy();
    expect(within(sheet).getByText("Tax total differs by 5.00")).toBeTruthy();
    expect(
      within(sheet)
        .getByRole("link", { name: "Open full invoice" })
        .getAttribute("href"),
    ).toBe("/invoices/i1");
  });

  it("says a file was not accepted, and never offers to preview or remove it", async () => {
    sessionStorage.setItem(
      RUN_KEY,
      JSON.stringify({
        invoices: [
          {
            fileName: "bad.pdf",
            status: "REJECTED",
            invoiceId: null,
            warnings: [],
            error: {
              code: "UNSUPPORTED_MEDIA_TYPE",
              message: "Only PDF, JPG and PNG are accepted",
            },
          },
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
    const files = await openFiles();
    expect(within(files).getByText("Not accepted")).toBeTruthy();
    expect(
      within(files).getByText("Only PDF, JPG and PNG are accepted"),
    ).toBeTruthy();
    expect(
      within(files).queryByRole("button", { name: "Remove from chat bad.pdf" }),
    ).toBeNull();
  });
});
