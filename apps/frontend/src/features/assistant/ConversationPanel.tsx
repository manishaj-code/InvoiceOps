import { Bot, History, Loader, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import type { AssistantResults, AssistantRunResult } from "@/types/assistant";
import type { Reader } from "@/types/assistant-chat";
import type { CardActions } from "./cards/CardView";
import { SuggestionButtons } from "./cards/SuggestionButtons";
import { useAttachments } from "./AttachTray";
import { ChatInput } from "./ChatInput";
import { HistorySheet } from "./HistorySheet";
import type { Staged } from "./file-routing";
import { notShownBy } from "./run-edit";
import { UploadReport, type UploadView } from "./UploadReport";
import type { StartState } from "./use-assistant-run";
import { TurnList } from "./TurnList";
import type { Turn } from "./turns";
import { lastQuery } from "./turns";

// Groq is the normal reader, so it needs no notice; only the other readers are announced.
const READS_WITH: Partial<Record<Reader, string>> = {
  bedrock: "Questions are read by the language model.",
  rules: "Questions are read by built-in rules (no language model in use).",
};

/** The right-hand side: uploads and their results, questions and answers, and the input. */
export function ConversationPanel({
  reader,
  run,
  results,
  resultsFailed,
  state,
  turns,
  pending,
  suggestions,
  actions,
  onUpload,
  onPreview,
  onSend,
  onClear,
  onOpenHistory,
  onRetry,
  onRetryResults,
  focus,
}: {
  /** How questions are read right now; unknown until the server has said. */
  reader: Reader | undefined;
  run: AssistantRunResult | null;
  results: AssistantResults | undefined;
  resultsFailed: boolean;
  state: StartState;
  turns: Turn[];
  pending: boolean;
  suggestions: readonly string[];
  actions: CardActions;
  onUpload: (staged: Staged) => Promise<boolean>;
  onPreview: (invoiceId: string) => void;
  onSend: (question: string) => void;
  /** Deletes the saved history, then empties the chat; reports its own failure. */
  onClear: () => Promise<void>;
  /** Shows an earlier day of the history as the conversation. */
  onOpenHistory: (turns: Turn[]) => void;
  onRetry: () => void;
  onRetryResults: () => void;
  /** What "it" points at, shown just above the question box. */
  focus: ReactNode;
}) {
  const [dragging, setDragging] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  // The question chosen in the history: the chat scrolls to it instead of to the end.
  const focusTurn = useRef<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const figure = lastQuery(turns).kpi;
  const attachments = useAttachments({ run, state, onUpload });

  const view: UploadView | null = run && {
    run,
    results,
    resultsFailed,
    onPreview,
    onRetryResults,
  };
  const uploads = turns.flatMap((turn) =>
    turn.role === "upload" ? [turn] : [],
  );
  // What a cleared chat no longer has a turn for is still shown, at the top.
  const earlier =
    run &&
    notShownBy(
      run,
      uploads.map((turn) => turn.batch),
    );
  // Download and reconciliation buttons appear once, on the newest upload with invoices.
  const inChat = new Set(run?.invoiceIds);
  const withButtons = [...uploads]
    .reverse()
    .find((turn) => turn.batch.invoiceIds.some((id) => inChat.has(id)))?.id;

  // A statement added on its own reports the comparison, so earlier uploads do not repeat it.
  const statementAlone = uploads.reduce(
    (last, turn) =>
      turn.batch.invoices.length === 0 &&
      turn.batch.statement.statementId !== null &&
      turn.batch.statement.statementId === run?.statement.statementId
        ? turns.indexOf(turn)
        : last,
    -1,
  );

  // Keep the newest answer in view. Not every environment can scroll (tests), so ask first.
  useEffect(() => {
    const wanted = focusTurn.current;
    focusTurn.current = null;
    const chosen = wanted && document.getElementById(`turn-${wanted}`);
    if (chosen) {
      chosen.scrollIntoView?.({ block: "start" });
      // A short flash shows which question was chosen; skipped where animation is missing.
      chosen.animate?.(
        [
          { backgroundColor: "var(--info-soft)" },
          { backgroundColor: "transparent" },
        ],
        { duration: 1800 },
      );
      return;
    }
    end.current?.scrollIntoView?.({ block: "end" });
  }, [turns, pending]);

  const hasFiles = (event: DragEvent) =>
    event.dataTransfer.types.includes("Files");
  const dragOver = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(true);
  };
  const drop = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    attachments.add(Array.from(event.dataTransfer.files));
  };
  return (
    <section
      aria-label="AI Assistant"
      onDragOver={dragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={drop}
      className={cn(
        "flex min-h-[30rem] flex-col overflow-hidden rounded-xl border bg-card workspace:min-h-0",
        dragging && "border-primary bg-info-soft",
      )}
    >
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3 sm:gap-3">
        <span
          aria-hidden
          className="hidden size-9 items-center justify-center rounded-full bg-primary/10 text-primary sm:flex"
        >
          <Bot className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">
            AI Assistant
          </h2>
          <p className="text-xs text-muted-foreground">
            Ask questions about your invoices and payments. Answers come from
            your organization's own records.
          </p>
          {reader && READS_WITH[reader] && (
            <p className="text-xs text-muted-foreground">
              {READS_WITH[reader]}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Earlier questions and answers, by day"
          onClick={() => setHistoryOpen(true)}
        >
          <History aria-hidden /> <span className="sr-only sm:not-sr-only">History</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          title="Deletes your questions and answers, here and in the history. Invoices, payments and audit history are not touched."
          onClick={() => setConfirmingClear(true)}
        >
          <Trash2 aria-hidden /> <span className="sr-only sm:not-sr-only">Clear chat</span>
        </Button>
      </header>

      {figure && (
        <p className="border-b bg-muted px-4 py-1.5 text-xs">
          Reporting period: {figure.periodLabel}.{" "}
          {figure.scope === "current_upload"
            ? "Files of this chat only."
            : "All records of your organization."}
        </p>
      )}

      <div
        // Focusable, so the history can be scrolled with the keyboard.
        tabIndex={0}
        role="region"
        aria-label="Conversation history"
        className="relative max-h-[60vh] min-h-48 flex-1 space-y-4 overflow-y-auto p-4 workspace:max-h-none workspace:min-h-0"
      >
        {view && earlier && (
          <UploadReport
            batch={earlier}
            view={view}
            actions={actions}
            showActions={!withButtons}
            summarisedBelow={statementAlone >= 0}
            live
          />
        )}
        {turns.length === 0 && (
          <div className="rounded-lg bg-muted px-4 py-3 text-sm">
            {run ? (
              <p>
                Ask a question about your files, or pick one of the quick
                questions below. You can attach or drop more files at any time.
              </p>
            ) : (
              <>
                <p className="font-medium">Get started</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                  <li>
                    Press Start Run on the left to upload invoices (PDF, JPG or
                    PNG), or attach them here.
                  </li>
                  <li>Add a bank statement CSV if you have one.</li>
                  <li>Or just ask a question below.</li>
                </ul>
              </>
            )}
          </div>
        )}
        <TurnList
          turns={turns}
          actions={actions}
          onRetry={onRetry}
          upload={(turn) =>
            view ? (
              <UploadReport
                batch={turn.batch}
                view={view}
                actions={actions}
                showActions={turn.id === withButtons}
                summarisedBelow={turns.indexOf(turn) < statementAlone}
              />
            ) : (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm">
                The files of this upload were removed from this chat.
              </p>
            )
          }
        />
        {pending && (
          <p
            role="status"
            className="flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Loader aria-hidden className="size-4 animate-spin" /> Working on
            it…
          </p>
        )}
        <div ref={end} />
      </div>

      <div className="space-y-3 border-t p-4">
        {focus}
        <div className="relative">
          <SuggestionButtons
            label="Quick questions"
            singleRow
            questions={suggestions}
            disabled={pending}
            onAsk={onSend}
          />
        </div>
        {attachments.tray && (
          <div className="relative workspace:max-h-56 workspace:overflow-y-auto">
            {attachments.tray}
          </div>
        )}
        <ChatInput
          pending={pending}
          onSend={onSend}
          onFiles={attachments.add}
        />
      </div>
      <ConfirmDialog
        open={confirmingClear}
        title="Clear chat and history?"
        description="This deletes all your questions and answers, on this screen and in your saved history. It cannot be undone. Invoices, payments and the audit history are not touched."
        confirmLabel="Clear chat and history"
        pending={clearing}
        onClose={() => setConfirmingClear(false)}
        onConfirm={() => {
          setClearing(true);
          void onClear().finally(() => {
            setClearing(false);
            setConfirmingClear(false);
          });
        }}
      />
      <HistorySheet
        open={historyOpen}
        locale={actions.locale}
        onClose={() => setHistoryOpen(false)}
        onOpen={(earlier, focusTurnId) => {
          focusTurn.current = focusTurnId;
          onOpenHistory(earlier);
        }}
      />
    </section>
  );
}
