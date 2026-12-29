/**
 * AI Assistant: documents and their status on the left, a conversation with result cards on the
 * right. Questions are answered from the organization's own records, never from the model.
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useProfile } from "@/features/auth/auth-context";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { cn } from "cn";
import { useAssistantExport, useAssistantResults } from "./api";
import type { CardActions } from "./cards/CardView";
import { useAssistantSuggestions, useClearHistory } from "./chat-api";
import { ConversationPanel } from "./ConversationPanel";
import { DocumentPreviewSheet } from "./DocumentPreviewSheet";
import type { Staged } from "./file-routing";
import { FilesPanel } from "./FilesPanel";
import { focusOf } from "./focus";
import { FocusPanel } from "./FocusPanel";
import { runRef, useAssistantRun } from "./use-assistant-run";
import { useConversation } from "./use-conversation";
import { CollapsibleWorkflow } from "./workflow/CollapsibleWorkflow";
import { pipelineSteps } from "./workflow/pipeline";
import { RunSheet, type RunSheetMode } from "./workflow/RunSheet";
import { useStatementSummary } from "./workflow/use-statement-summary";
import { WorkflowPanel } from "./workflow/WorkflowPanel";

export function AssistantPage() {
  const { organization } = useProfile();
  const { owner, run, state, start, removeInvoice, removeStatement } =
    useAssistantRun();
  const ref = runRef(run);
  const results = useAssistantResults(ref);
  const download = useAssistantExport(ref);
  const conversation = useConversation(owner, ref);
  const suggestions = useAssistantSuggestions();
  const clearHistory = useClearHistory();
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<RunSheetMode | null>(null);
  const [workflow, setWorkflow] = useLocalStorage(
    "invoiceops.assistant.workflow",
    "open",
  );
  const workflowHidden = workflow === "hidden";

  const previewing = results.data?.invoices.find(
    (invoice) => invoice.invoiceId === previewId,
  );
  const { send, pending, propose, proposeRecon, addUpload } = conversation;
  const focus = focusOf(conversation.turns, run, results.data?.invoices);
  const statement = useStatementSummary(run?.statement.statementId ?? null);
  const steps = pipelineSteps({
    run,
    results: results.data,
    statement,
    uploading: state.phase === "uploading",
  });
  const upload = async (staged: Staged) => {
    const added = await start(staged);
    if (added) addUpload(added);
    return added !== null;
  };
  /** A new run replaces the chat only when its files are in; a failure keeps the old one. */
  const startNewRun = async (staged: Staged) => {
    const added = await start(staged, { fresh: true });
    if (!added) return;
    conversation.clear();
    addUpload(added);
    setSheet(null);
  };
  const actions: CardActions = useMemo(
    () => ({
      locale: organization.locale,
      idle: !pending,
      canDownload: ref !== null && ref.invoiceIds.length > 0,
      downloading: download.isPending,
      onAsk: (question) => void send(question),
      onNextPage: (search) => void send("Show the next page", { search }),
      onNextBankPage: (bankSearch) =>
        void send("Show the next page", { bankSearch }),
      onShowTransaction: (transactionId) =>
        void send("Show that payment", { transactionId }),
      onDownload: () => download.mutate(),
      onCompareDuplicates: (invoiceId) =>
        void send("Is this invoice a duplicate?", { invoiceId }),
      onPropose: (action, invoiceId) => void propose(action, invoiceId),
      onProposeRecon: (target) => void proposeRecon(target),
    }),
    [organization.locale, pending, send, propose, proposeRecon, ref, download],
  );

  return (
    // `data-workspace` makes the layout give this page exactly the height of the window.
    <div
      data-workspace
      className="space-y-4 workspace:flex workspace:min-h-0 workspace:flex-1 workspace:flex-col"
    >
      <h1 className="sr-only">AI Assistant</h1>
      <div
        className={cn(
          "grid gap-4 workspace:min-h-0 workspace:flex-1 workspace:grid-rows-[minmax(0,1fr)]",
          workflowHidden
            ? "lg:grid-cols-[auto_minmax(0,1fr)]"
            : "lg:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]",
        )}
      >
        <CollapsibleWorkflow
          hidden={workflowHidden}
          onShow={() => setWorkflow("open")}
          onStartRun={() => setSheet("new")}
        >
          <WorkflowPanel
            steps={steps}
            hasRun={run !== null}
            busy={pending}
            onStartRun={() => setSheet("new")}
            onShowFiles={() => setSheet(run ? "files" : "new")}
            onAsk={(question) => void send(question)}
            onOpenAssistant={() =>
              document
                .querySelector<HTMLElement>(
                  'section[aria-label="AI Assistant"] textarea',
                )
                ?.focus()
            }
            onHide={() => setWorkflow("hidden")}
          />
        </CollapsibleWorkflow>
        <ConversationPanel
          focus={<FocusPanel focus={focus} locale={organization.locale} />}
          reader={suggestions.data?.interpreter}
          run={run}
          results={results.data}
          resultsFailed={results.isError}
          state={state}
          onUpload={upload}
          onPreview={setPreviewId}
          turns={conversation.turns}
          pending={pending}
          suggestions={suggestions.data?.questions ?? []}
          actions={actions}
          onSend={(question) => void send(question)}
          onClear={async () => {
            try {
              await clearHistory.mutateAsync();
              conversation.clear();
              toast.success("Chat and history cleared.");
            } catch {
              toast.error(
                "The history could not be cleared. Nothing was deleted.",
              );
            }
          }}
          onOpenHistory={conversation.open}
          onRetry={conversation.retry}
          onRetryResults={() => void results.refetch()}
        />
      </div>
      <RunSheet mode={sheet} onClose={() => setSheet(null)}>
        <FilesPanel
          run={sheet === "new" ? null : run}
          results={results.data}
          state={state}
          onStart={(staged) => void startNewRun(staged)}
          onPreview={(invoiceId) => {
            setSheet(null);
            setPreviewId(invoiceId);
          }}
          onRemoveInvoice={(invoiceId) => {
            removeInvoice(invoiceId);
            toast.success(
              "Removed from this chat. The invoice is still in InvoiceOps.",
            );
          }}
          onRemoveStatement={() => {
            removeStatement();
            toast.success(
              "Removed from this chat. The bank statement is still in InvoiceOps.",
            );
          }}
        />
      </RunSheet>
      <DocumentPreviewSheet
        invoice={previewing ?? null}
        locale={organization.locale}
        onClose={() => setPreviewId(null)}
      />
    </div>
  );
}
