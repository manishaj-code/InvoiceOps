import { Download } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import type { AssistantInvoice, AssistantResults } from "@/types/assistant";
import type { CardActions } from "./cards/CardView";
import { MATCH_LABEL } from "./conversation";
import { InvoiceCard } from "./InvoiceCard";
import { ExtractedFields, LineItems, Section } from "./InvoiceExtraction";

function Proposal({
  invoice,
  compared,
}: {
  invoice: AssistantInvoice;
  compared: boolean;
}) {
  const { proposal } = invoice;
  return (
    <p>
      <span className="text-muted-foreground">Reconciliation: </span>
      {proposal ? (
        <span title={proposal.note}>
          {proposal.confirmed
            ? "Already matched"
            : MATCH_LABEL[proposal.matchClass]}
          {proposal.ambiguous && " (choose one)"}
        </span>
      ) : compared ? (
        "Not compared"
      ) : (
        "Reconcile manually"
      )}
    </p>
  );
}

/** Everything read from one invoice, and the ways to look further without leaving the chat. */
function Extraction({
  invoice,
  actions,
  onPreview,
}: {
  invoice: AssistantInvoice;
  actions: CardActions;
  onPreview: (invoiceId: string) => void;
}) {
  const name = invoice.invoiceNumber ?? invoice.fileName;
  return (
    <>
      <Section title="Extracted fields and line items">
        <ExtractedFields fields={invoice.fields} />
        <p className="pt-2 font-medium">Line items</p>
        <LineItems
          lines={invoice.lines}
          currency={invoice.currency}
          locale={actions.locale}
        />
      </Section>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`View document and checks: ${name}`}
          onClick={() => onPreview(invoice.invoiceId)}
        >
          View document
        </Button>
        {invoice.workflow.openDuplicates > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!actions.idle}
            aria-label={`Compare duplicates of ${name}`}
            onClick={() => actions.onCompareDuplicates(invoice.invoiceId)}
          >
            Compare duplicates
          </Button>
        )}
      </div>
    </>
  );
}

/** What was extracted, per invoice, with the download and the way on to Reconciliation. */
export function ResultsPanel({
  results,
  actions,
  showActions,
  onPreview,
}: {
  results: AssistantResults;
  actions: CardActions;
  showActions: boolean;
  onPreview: (invoiceId: string) => void;
}) {
  const titleId = useId();
  const { invoices, allFinished, reconciliation } = results;
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="text-base font-semibold">
          Extracted details
        </h2>
        {showActions && (
          <div className="flex flex-wrap gap-2">
            {reconciliation.available && (
              <Button
                variant="outline"
                disabled={!actions.idle}
                onClick={() => actions.onAsk("Show my bank statement")}
              >
                Handle bank rows
              </Button>
            )}
            {reconciliation.available && (
              <Button variant="outline" asChild>
                <Link
                  to={`/reconciliation/${reconciliation.statement?.id ?? ""}`}
                >
                  Open in Reconciliation
                </Link>
              </Button>
            )}
            <Button
              disabled={!allFinished || actions.downloading}
              onClick={actions.onDownload}
            >
              <Download aria-hidden />
              Download Excel
            </Button>
          </div>
        )}
      </div>
      <ul
        aria-label="Extracted invoices and their reconciliation proposal"
        className="divide-y rounded-lg border bg-card text-sm"
      >
        {invoices.map((invoice) => (
          <InvoiceCard
            key={invoice.invoiceId}
            invoice={invoice}
            locale={actions.locale}
            busy={!actions.idle}
            onPropose={actions.onPropose}
          >
            {!invoice.error && (
              <>
                <Proposal
                  invoice={invoice}
                  compared={reconciliation.available}
                />
                {invoice.finished && (
                  <Extraction
                    invoice={invoice}
                    actions={actions}
                    onPreview={onPreview}
                  />
                )}
              </>
            )}
          </InvoiceCard>
        ))}
      </ul>
    </section>
  );
}
