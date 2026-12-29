import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AssistantResults, AssistantRunResult } from "@/types/assistant";
import { CollapsibleWorkflow } from "./CollapsibleWorkflow";
import { pipelineSteps, type PipelineInput } from "./pipeline";
import { WorkflowPanel } from "./WorkflowPanel";

const run = {
  invoices: [],
  invoiceIds: ["i1", "i2"],
  statement: { status: "NOT_PROVIDED", statementId: null, message: "" },
} as unknown as AssistantRunResult;

const invoice = (invoiceId: string, displayStatus: string) => ({
  invoiceId,
  displayStatus,
  finished: true,
  error: null,
  paymentStatus: "UNPAID",
});

const results = (...invoices: ReturnType<typeof invoice>[]) =>
  ({ allFinished: true, invoices }) as unknown as AssistantResults;

const input = (over: Partial<PipelineInput> = {}): PipelineInput => ({
  run,
  results: results(invoice("i1", "APPROVED"), invoice("i2", "NEEDS_REVIEW")),
  statement: undefined,
  uploading: false,
  ...over,
});

const read = (value: PipelineInput) =>
  pipelineSteps(value).map((step) => [step.summary, step.state]);

afterEach(cleanup);

describe("steps of a run", () => {
  it("starts with nothing before a run", () => {
    const steps = pipelineSteps(input({ run: null, results: undefined }));
    expect(steps.map((step) => step.state)).toEqual(Array(5).fill("pending"));
    expect(steps.filter((step) => step.hasDetails).map((s) => s.id)).toEqual([
      "upload",
    ]);
  });

  it("counts the run's own invoices", () => {
    expect(read(input())).toEqual([
      ["2 invoices uploaded", "completed"],
      ["2 extracted", "completed"],
      ["1 waiting for review", "progress"],
      ["1 awaiting payment", "pending"],
      ["No bank statement", "pending"],
    ]);
  });

  it("shows extraction working until every file is read", () => {
    const step = pipelineSteps(input({ results: undefined }))[1];
    expect([step.summary, step.working, step.state]).toEqual([
      "Extracting: 0 of 2 done…",
      true,
      "progress",
    ]);
  });
});

function show(busy = false) {
  const spies = { onStartRun: vi.fn(), onShowFiles: vi.fn(), onAsk: vi.fn() };
  render(
    <WorkflowPanel
      steps={pipelineSteps(input())}
      hasRun
      busy={busy}
      onOpenAssistant={vi.fn()}
      onHide={vi.fn()}
      {...spies}
    />,
  );
  return spies;
}

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });

describe("workflow panel", () => {
  it("starts a run, opens its files and asks about its records", () => {
    const spies = show();
    fireEvent.click(button("Start Run"));
    fireEvent.click(button("View details: Upload Invoice"));
    fireEvent.click(button("View details: Review & Approval"));
    expect(spies.onStartRun).toHaveBeenCalledOnce();
    expect(spies.onShowFiles).toHaveBeenCalledOnce();
    expect(spies.onAsk).toHaveBeenCalledWith(
      "Show invoices that need review in this chat",
    );
  });

  it("holds questions while one is pending, and folds the steps away", () => {
    show(true);
    expect(button("View details: Extraction").disabled).toBe(true);
    fireEvent.click(button("Workflow Steps (1 Run)"));
    expect(screen.queryByText("Review & Approval")).toBeNull();
  });
});

describe("hiding the workflow", () => {
  function Harness({ onStartRun }: { onStartRun: () => void }) {
    const [hidden, setHidden] = useState(false);
    return (
      <CollapsibleWorkflow
        hidden={hidden}
        onShow={() => setHidden(false)}
        onStartRun={onStartRun}
      >
        <WorkflowPanel
          steps={pipelineSteps(input())}
          hasRun
          busy={false}
          onStartRun={onStartRun}
          onShowFiles={vi.fn()}
          onAsk={vi.fn()}
          onOpenAssistant={vi.fn()}
          onHide={() => setHidden(true)}
        />
      </CollapsibleWorkflow>
    );
  }

  it("hides to a strip that can still start a run, then comes back as left", () => {
    const onStartRun = vi.fn();
    render(<Harness onStartRun={onStartRun} />);
    fireEvent.click(button("Workflow Steps (1 Run)"));

    fireEvent.click(button("Hide workflow"));
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(document.activeElement).toBe(button("Show workflow"));
    fireEvent.click(button("Start Run"));
    expect(onStartRun).toHaveBeenCalledOnce();

    fireEvent.click(button("Show workflow"));
    expect(screen.getByRole("navigation")).toBeTruthy();
    expect(document.activeElement).toBe(button("Hide workflow"));
    expect(screen.queryByText("Review & Approval")).toBeNull();
  });
});
