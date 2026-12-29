import { CheckCircle2, Send } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Money } from "@/components/app/Money";
import { StatusChip } from "@/components/app/StatusChip";
import { Button } from "@/components/ui/button";
import type { AssistantAction, InvoiceRow } from "@/types/assistant";
import { paymentOf } from "./payment-label";

/** Why no action is offered; the approval reason once the invoice is with the approver. */
function blockedBy({ workflow }: InvoiceRow): string | null {
  const { submit, approve, reviewStatus } = workflow;
  if (submit.allowed || approve.allowed) return null;
  return reviewStatus === "REVIEWED" && approve.code !== "FORBIDDEN"
    ? approve.reason
    : submit.reason;
}

/**
 * One invoice: what was read, why it needs a person and what can be done now. The server
 * decides what is offered; a button only asks for the confirmation card.
 */
export function InvoiceCard({
  invoice,
  locale,
  busy,
  onPropose,
  children,
}: {
  invoice: InvoiceRow;
  locale: string;
  /** True while a question or an action is on its way. */
  busy: boolean;
  onPropose: (action: AssistantAction, invoiceId: string) => void;
  children?: ReactNode;
}) {
  const { workflow } = invoice;
  const name = invoice.invoiceNumber ?? invoice.fileName;
  const reason = invoice.error ? null : blockedBy(invoice);
  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          className="min-w-0 flex-1 break-all font-medium underline"
          to={`/invoices/${invoice.invoiceId}`}
        >
          {invoice.fileName}
        </Link>
        <StatusChip
          status={invoice.finished ? invoice.displayStatus : "PROCESSING"}
        />
      </div>

      {invoice.error ? (
        <p className="text-destructive">{invoice.error}</p>
      ) : (
        <p className="flex flex-wrap gap-x-3 text-muted-foreground">
          <span>{invoice.invoiceNumber ?? "No invoice number"}</span>
          <span>{invoice.vendorName ?? "No vendor"}</span>
          <Money
            value={invoice.totalAmount}
            currency={invoice.currency}
            locale={locale}
          />
          {invoice.dueDate && <span>Due {invoice.dueDate}</span>}
          {invoice.finished && <span>Payment: {paymentOf(invoice)}</span>}
        </p>
      )}

      {children}

      {!invoice.error && workflow.reviewReasons.length > 0 && (
        <ul
          aria-label={`Why ${name} needs checking`}
          className="list-disc space-y-0.5 pl-5"
        >
          {workflow.reviewReasons.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {workflow.submit.allowed && (
          <Button
            type="button"
            size="sm"
            disabled={busy}
            aria-label={`Submit for approval: ${name}`}
            onClick={() => onPropose("submit", invoice.invoiceId)}
          >
            <Send aria-hidden /> Submit for approval
          </Button>
        )}
        {workflow.approve.allowed && (
          <Button
            type="button"
            size="sm"
            disabled={busy}
            aria-label={`Approve: ${name}`}
            onClick={() => onPropose("approve", invoice.invoiceId)}
          >
            <CheckCircle2 aria-hidden /> Approve
          </Button>
        )}
        <Button variant="outline" size="sm" asChild>
          <Link
            to={`/invoices/${invoice.invoiceId}`}
            aria-label={`Open review of ${name}`}
          >
            Open review
          </Link>
        </Button>
        {reason && <span className="text-muted-foreground">{reason}</span>}
      </div>
    </li>
  );
}
