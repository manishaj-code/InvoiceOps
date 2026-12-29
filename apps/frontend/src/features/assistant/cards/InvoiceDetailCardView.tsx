/** Everything stored about one invoice. The server wrote the answer and every value. */
import { useState } from "react";
import { FactList } from "@/components/app/FactList";
import { Money } from "@/components/app/Money";
import { Button } from "@/components/ui/button";
import type { InvoiceDetailCard } from "@/types/assistant-chat";
import { enumLabel } from "@/utils/format";
import { DocumentPreviewSheet } from "../DocumentPreviewSheet";
import { InvoiceCard } from "../InvoiceCard";
import { ExtractedFields, LineItems, Rows, Section } from "../InvoiceExtraction";
import type { CardActions } from "./CardView";

const DASH = "—";

export function InvoiceDetailCardView({
  card,
  actions,
}: {
  card: InvoiceDetailCard;
  actions: CardActions;
}) {
  const [preview, setPreview] = useState(false);
  const { invoice, payments, matches, mentions, aspect } = card;
  const { locale } = actions;
  const name = invoice.invoiceNumber ?? invoice.fileName;
  const money = (value: string | null, currency = invoice.currency) => (
    <Money value={value} currency={currency} locale={locale} />
  );
  const about = (...aspects: string[]) => aspects.includes(aspect);

  return (
    <section aria-label={`Details of ${name}`} className="space-y-2 text-sm">
      <p className="font-medium">{card.answer}</p>
      <p className="text-xs text-muted-foreground">
        {card.scope === "current_upload"
          ? "Data scope: the files uploaded in this chat"
          : "Data scope: all records of your organization"}
      </p>
      <ul className="rounded-lg border bg-card">
        <InvoiceCard
          invoice={invoice}
          locale={locale}
          busy={!actions.idle}
          onPropose={actions.onPropose}
        />
      </ul>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setPreview(true)}
      >
        View document
      </Button>
      <FactList
        label="Invoice facts"
        columns={2}
        facts={[
          { label: "Invoice date", value: invoice.invoiceDate ?? DASH },
          { label: "Due date", value: invoice.dueDate ?? DASH },
          { label: "Subtotal", value: money(invoice.subtotal) },
          { label: "Tax", value: money(invoice.taxTotal) },
          { label: "Total", value: money(invoice.totalAmount) },
          // Only roles that see payment records are told what is owed.
          ...(payments
            ? [{ label: "Outstanding", value: money(payments.outstanding) }]
            : []),
        ]}
      />

      <Section title="Extracted fields" open={about("overview", "ship_to")}>
        <ExtractedFields fields={invoice.fields} />
      </Section>

      <Section title="Line items" open={about("lines")}>
        <LineItems
          lines={invoice.lines}
          currency={invoice.currency}
          locale={locale}
        />
      </Section>

      <Section title="Validation issues" open={about("overview")}>
        <Rows
          items={invoice.issues.map((issue) => ({
            key: `${issue.code}-${issue.message}`,
            content: issue.message,
          }))}
        />
      </Section>

      <Section title="Possible duplicates" open={card.duplicates.length > 0}>
        <Rows
          items={card.duplicates.map((match) => ({
            key: match.matched.invoiceId,
            content: (
              <>
                <span>{match.matched.invoiceNumber ?? "No number"}</span>
                <span>{enumLabel(match.decision)}</span>
                <span className="min-w-0 flex-1">
                  {match.reasons.join("; ")}
                </span>
              </>
            ),
          }))}
        />
      </Section>

      <Section title="Approval history" open={about("approver", "status")}>
        <Rows
          items={card.approvals.map((entry) => ({
            key: `${entry.action}-${entry.at}`,
            content: (
              <>
                <span>{enumLabel(entry.action)}</span>
                <span>{entry.by ?? "Former member"}</span>
                <span>{entry.at.slice(0, 10)}</span>
                {entry.comment && <span>{entry.comment}</span>}
              </>
            ),
          }))}
        />
      </Section>

      <Section
        title="Payments and adjustments"
        open={about("payment", "outstanding")}
      >
        {payments ? (
          <Rows
            items={[
              ...payments.allocations.map((item, index) => ({
                key: `a${index}`,
                content: (
                  <>
                    <span>{item.paymentNumber}</span>
                    <span>{item.paymentDate}</span>
                    {money(item.amount)}
                    {item.reference && <span>Ref {item.reference}</span>}
                    {item.reversed && <span>Reversed</span>}
                  </>
                ),
              })),
              ...payments.adjustments.map((item, index) => ({
                key: `j${index}`,
                content: (
                  <>
                    <span>Adjustment</span>
                    {money(item.amount)}
                    <span>{item.reason}</span>
                  </>
                ),
              })),
            ]}
          />
        ) : (
          <p className="text-muted-foreground">
            Your role cannot see payment records.
          </p>
        )}
      </Section>

      <Section title="Bank matches" open={about("reconciliation")}>
        {matches ? (
          <Rows
            items={matches.map((match) => ({
              key: match.matchId,
              content: (
                <>
                  <span>{match.transactionDate}</span>
                  {money(match.transactionAmount, match.currency)}
                  <span>{enumLabel(match.status)}</span>
                  <span>{enumLabel(match.matchClass)}</span>
                  <span>{match.paymentNumber}</span>
                  <span className="min-w-0 flex-1">
                    {match.reference ?? match.description ?? ""}
                  </span>
                </>
              ),
            }))}
          />
        ) : (
          <p className="text-muted-foreground">
            Your role cannot see bank reconciliation.
          </p>
        )}
      </Section>

      {mentions && mentions.length > 0 && (
        <Section
          title="Rows that quote this number (not matched, not proof of payment)"
          open={about("reconciliation")}
        >
          <Rows
            items={mentions.map((row) => ({
              key: row.transactionId,
              content: (
                <>
                  <span>{row.transactionDate}</span>
                  {money(row.amount, row.currency)}
                  <span>{enumLabel(row.reconState)}</span>
                  <span className="min-w-0 flex-1">
                    {row.description ?? row.reference ?? ""}
                  </span>
                </>
              ),
            }))}
          />
        </Section>
      )}

      {preview && (
        <DocumentPreviewSheet
          invoice={invoice}
          locale={locale}
          initialTab="document"
          onClose={() => setPreview(false)}
        />
      )}
    </section>
  );
}
