/** The left side: start a run, then follow it from upload to reconciliation. */
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  CloudUpload,
  CreditCard,
  Info,
  Loader,
  PanelLeftClose,
  Play,
  Scale,
  ScanText,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import type { PipelineStep, StepId, StepState } from "./pipeline";

const ICONS: Record<StepId, LucideIcon> = {
  upload: CloudUpload,
  extraction: ScanText,
  review: ClipboardCheck,
  payment: CreditCard,
  reconciliation: Scale,
};

const STATE: Record<StepState, { label: string; className: string }> = {
  completed: {
    label: "Completed",
    className: "bg-success-soft text-success-ink",
  },
  progress: {
    label: "In progress",
    className: "bg-warning-soft text-warning-ink",
  },
  action: {
    label: "Action required",
    className: "bg-warning-soft text-warning-ink",
  },
  pending: { label: "Pending", className: "bg-muted text-muted-foreground" },
};

function Chip({ label, className }: { label: string; className: string }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
        className,
      )}
    >
      {label}
    </span>
  );
}

const overall = (steps: readonly PipelineStep[], hasRun: boolean) => {
  if (!hasRun)
    return { label: "Not started", className: STATE.pending.className };
  return steps.every((step) => step.state === "completed")
    ? STATE.completed
    : { label: "In progress", className: "bg-info-soft text-info-ink" };
};

export function WorkflowPanel({
  steps,
  hasRun,
  busy,
  onStartRun,
  onShowFiles,
  onAsk,
  onOpenAssistant,
  onHide,
}: {
  steps: readonly PipelineStep[];
  hasRun: boolean;
  /** True while a question or an action is on its way. */
  busy: boolean;
  onStartRun: () => void;
  onShowFiles: () => void;
  onAsk: (question: string) => void;
  onOpenAssistant: () => void;
  onHide: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [asked, setAsked] = useState<StepId | null>(null);

  return (
    <nav aria-label="Invoice workflow" className="space-y-3">
      <div className="flex items-center gap-3 rounded-xl border bg-info-soft p-3">
        <Workflow aria-hidden className="size-6 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Invoice Workflow</h2>
          <p className="text-xs text-muted-foreground">
            Complete your invoice to payment process
          </p>
        </div>
        <Chip {...overall(steps, hasRun)} />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Hide workflow"
          title="Hide workflow"
          onClick={onHide}
        >
          <PanelLeftClose aria-hidden />
        </Button>
      </div>

      <div className="space-y-2 rounded-xl border bg-card p-3">
        <Button
          type="button"
          size="lg"
          className="w-full text-base"
          onClick={onStartRun}
        >
          <Play aria-hidden /> Start Run
        </Button>
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Info aria-hidden className="size-3.5" />
          This will start a new run of the workflow.
        </p>
      </div>

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {hasRun ? "Workflow Steps (1 Run)" : "Workflow Steps"}
        {open ? (
          <ChevronUp aria-hidden className="size-4" />
        ) : (
          <ChevronDown aria-hidden className="size-4" />
        )}
      </button>

      {open && (
        <ol className="space-y-2">
          {steps.map((step, index) => {
            const Icon = ICONS[step.id];
            const done = step.state === "completed";
            const active = step.state === "progress" || step.state === "action";
            const loading = busy && asked === step.id;
            return (
              <li key={step.id} className="relative flex gap-2">
                {index < steps.length - 1 && (
                  <span
                    aria-hidden
                    className="absolute top-9 -bottom-4 left-3 w-px bg-border"
                  />
                )}
                <span
                  aria-hidden
                  className={cn(
                    "z-10 mt-3 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    done
                      ? "bg-success text-primary-foreground"
                      : active
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-3.5" /> : index + 1}
                </span>
                <div
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "min-w-0 flex-1 rounded-xl border bg-card p-3",
                    active && "border-primary bg-info-soft",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <Icon
                      aria-hidden
                      className="mt-0.5 size-4 shrink-0 text-primary"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <h3 className="text-sm font-semibold">{step.title}</h3>
                        <Chip {...STATE[step.state]} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {step.description}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    {step.working || loading ? (
                      <span
                        role="status"
                        className="flex items-center gap-1.5 text-primary"
                      >
                        <Loader aria-hidden className="size-3.5 animate-spin" />
                        {loading ? "Loading this step…" : step.summary}
                      </span>
                    ) : (
                      <span>{step.summary}</span>
                    )}
                    {step.hasDetails && !loading && (
                      <button
                        type="button"
                        disabled={step.question !== null && busy}
                        aria-label={`View details: ${step.title}`}
                        onClick={() => {
                          if (step.question === null) return onShowFiles();
                          setAsked(step.id);
                          onAsk(step.question);
                        }}
                        className="ml-auto flex items-center gap-1 rounded font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                      >
                        View details{" "}
                        <ArrowRight aria-hidden className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <button
        type="button"
        onClick={onOpenAssistant}
        className="flex w-full items-center gap-3 rounded-xl border bg-accent p-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Bot aria-hidden className="size-6 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">AI Assistant</span>
          <span className="block text-xs text-muted-foreground">
            Ask questions about invoices, payments and reports.
          </span>
        </span>
        <ArrowRight aria-hidden className="size-4 shrink-0 text-primary" />
      </button>
    </nav>
  );
}
