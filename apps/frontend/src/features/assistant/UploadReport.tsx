/** One upload as the conversation shows it: what was sent, its progress and what was read. */
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import type { AssistantResults, AssistantRunResult } from "@/types/assistant";
import type { CardActions } from "./cards/CardView";
import { buildConversation } from "./conversation";
import { MessageList } from "./MessageList";
import { ResultsPanel } from "./ResultsPanel";
import { hasStatement, stillInChat } from "./run-edit";

export interface UploadView {
  /** Everything in the chat now; an upload shows only what is still part of it. */
  run: AssistantRunResult;
  results: AssistantResults | undefined;
  resultsFailed: boolean;
  onPreview: (invoiceId: string) => void;
  onRetryResults: () => void;
}

/** The results of this upload's invoices; undefined until all of them have been read. */
function resultsOf(
  batch: AssistantRunResult,
  results: AssistantResults | undefined,
): AssistantResults | undefined {
  if (!results) return undefined;
  const ids = new Set(batch.invoiceIds);
  const invoices = results.invoices.filter((i) => ids.has(i.invoiceId));
  if (invoices.length < ids.size) return undefined;
  return {
    ...results,
    invoices,
    allFinished: invoices.every((invoice) => invoice.finished),
  };
}

export function UploadReport({
  batch,
  view,
  actions,
  showActions,
  summarisedBelow = false,
  live = false,
}: {
  batch: AssistantRunResult;
  view: UploadView;
  actions: CardActions;
  /** Download and reconciliation buttons: on one upload only, they cover the whole chat. */
  showActions: boolean;
  /** A later upload brought only the statement and reports the comparison. */
  summarisedBelow?: boolean;
  /** True outside the conversation log, where progress must be announced on its own. */
  live?: boolean;
}) {
  const shown = stillInChat(batch, view.run);
  if (
    shown.invoices.length === 0 &&
    shown.invoiceIds.length === 0 &&
    shown.statement.status === "NOT_PROVIDED"
  )
    return (
      <p className="rounded-lg bg-muted px-3 py-2 text-sm">
        The files of this upload were removed from this chat.
      </p>
    );

  const results = resultsOf(shown, view.results);
  const messages = buildConversation(shown, results, view.resultsFailed, {
    hasStatement: hasStatement(view.run),
    summarisedBelow,
    results: view.results,
  });
  return (
    <div className="space-y-3">
      <MessageList messages={messages} live={live} />
      {view.resultsFailed && shown.invoiceIds.length > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={view.onRetryResults}
        >
          Load progress again
        </Button>
      )}
      {shown.statement.status === "NEEDS_MAPPING" && (
        <Button variant="outline" size="sm" asChild>
          <Link to="/reconciliation">Import it in Reconciliation</Link>
        </Button>
      )}
      {shown.invoiceIds.length === 0 && hasStatement(shown) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!actions.idle}
          onClick={() => actions.onAsk("Show my bank statement")}
        >
          Show the statement
        </Button>
      )}
      {results && results.invoices.length > 0 && (
        <ResultsPanel
          // The export covers the whole chat, so it waits for every upload.
          results={{ ...results, allFinished: view.results!.allFinished }}
          actions={actions}
          showActions={showActions}
          onPreview={view.onPreview}
        />
      )}
    </div>
  );
}
