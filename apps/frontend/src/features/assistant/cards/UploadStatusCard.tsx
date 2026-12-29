import { Link } from "react-router";
import { Money } from "@/components/app/Money";
import { StatusChip } from "@/components/app/StatusChip";
import type { ChatCard } from "@/types/assistant-chat";

type UploadStatus = Extract<ChatCard, { type: "upload_status" }>;

const SCOPE_LABEL: Record<UploadStatus["scope"], string> = {
  current_upload: "Data scope: the files uploaded in this chat",
  organization: "Data scope: all records of your organization",
  none: "Data scope: none",
};

/** Where the files of the current upload stand, read from the invoice records. */
export function UploadStatusCard({
  card,
  locale,
}: {
  card: UploadStatus;
  locale: string;
}) {
  const { reconciliation } = card;
  return (
    <section
      aria-label="Status of the uploaded files"
      className="space-y-3 text-sm"
    >
      <p className="text-xs text-muted-foreground">{SCOPE_LABEL[card.scope]}</p>
      <ul className="divide-y rounded-lg border bg-card">
        {card.invoices.map((invoice) => (
          <li key={invoice.invoiceId} className="space-y-1 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-all font-medium">
                {invoice.fileName}
              </span>
              <StatusChip
                status={invoice.error ? "FAILED" : invoice.displayStatus}
              />
            </div>
            {invoice.error ? (
              <p className="text-destructive">{invoice.error}</p>
            ) : (
              <p className="text-muted-foreground">
                {[invoice.invoiceNumber, invoice.vendorName]
                  .filter(Boolean)
                  .join(" · ") ||
                  (invoice.finished
                    ? "No invoice number or vendor was read"
                    : "Still processing")}
                {invoice.finished && (
                  <>
                    {" · "}
                    <Money
                      value={invoice.totalAmount}
                      currency={invoice.currency}
                      locale={locale}
                    />
                    {invoice.issueCount > 0 &&
                      ` · ${invoice.issueCount} validation issue${invoice.issueCount === 1 ? "" : "s"}`}
                  </>
                )}
              </p>
            )}
            <Link
              to={`/invoices/${invoice.invoiceId}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              Open invoice {invoice.invoiceNumber ?? invoice.fileName}
            </Link>
          </li>
        ))}
      </ul>
      {card.statement && (
        <p>
          Bank statement {card.statement.fileName}:{" "}
          {card.statement.importedRows} rows imported
          {card.statement.skippedRows > 0 &&
            `, ${card.statement.skippedRows} skipped`}
          .
        </p>
      )}
      {reconciliation.available ? (
        <p>
          {reconciliation.debitCount} outgoing bank debit
          {reconciliation.debitCount === 1 ? "" : "s"} compared;{" "}
          {reconciliation.unassignedDebitCount} without a proposed invoice.
          Proposals are suggestions only: nothing is confirmed or recorded.
        </p>
      ) : (
        reconciliation.message && <p>{reconciliation.message}</p>
      )}
      {!card.allFinished && (
        <p className="text-muted-foreground">
          Extraction is still running. Ask again in a moment.
        </p>
      )}
    </section>
  );
}
