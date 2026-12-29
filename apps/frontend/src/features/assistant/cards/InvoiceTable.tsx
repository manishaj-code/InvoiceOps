import { CheckCircle2, Send } from "lucide-react";
import { Link } from "react-router";
import { Money } from "@/components/app/Money";
import { StatusChip } from "@/components/app/StatusChip";
import { Button } from "@/components/ui/button";
import type { AssistantAction, InvoiceRow } from "@/types/assistant";
import { formatDate } from "@/utils/format";
import { paymentOf } from "../payment-label";

const HEADINGS = [
  "Invoice No.",
  "Vendor",
  "Amount",
  "Invoice Date",
  "Status",
  "Action",
];

/** Listed invoices side by side. The server decides which actions each row offers. */
export function InvoiceTable({
  invoices,
  locale,
  busy,
  onPropose,
}: {
  invoices: InvoiceRow[];
  locale: string;
  busy: boolean;
  onPropose: (action: AssistantAction, invoiceId: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted text-xs">
          <tr>
            {HEADINGS.map((heading) => (
              <th key={heading} scope="col" className="px-3 py-2 font-semibold">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {invoices.map((invoice) => {
            const { workflow } = invoice;
            const name = invoice.invoiceNumber ?? invoice.fileName;
            return (
              <tr key={invoice.invoiceId} className="align-top">
                <td className="px-3 py-2">
                  <span className="font-medium break-all">{name}</span>
                  {invoice.error && (
                    <p className="text-xs text-destructive">{invoice.error}</p>
                  )}
                  {!invoice.error && workflow.reviewReasons.length > 0 && (
                    <details className="text-xs text-muted-foreground">
                      <summary className="cursor-pointer">
                        {workflow.reviewReasons.length} to check
                      </summary>
                      <ul
                        aria-label={`Why ${name} needs checking`}
                        className="list-disc pl-4"
                      >
                        {workflow.reviewReasons.map((text) => (
                          <li key={text}>{text}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </td>
                <td className="px-3 py-2">
                  {invoice.vendorName ?? "No vendor"}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <Money
                    value={invoice.totalAmount}
                    currency={invoice.currency}
                    locale={locale}
                  />
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {invoice.invoiceDate
                    ? formatDate(invoice.invoiceDate, locale)
                    : "Not read"}
                </td>
                <td className="px-3 py-2">
                  <StatusChip
                    status={
                      invoice.finished ? invoice.displayStatus : "PROCESSING"
                    }
                  />
                  {invoice.finished && !invoice.error && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Payment: {paymentOf(invoice)}
                    </p>
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        to={`/invoices/${invoice.invoiceId}`}
                        aria-label={`Open review of ${name}`}
                      >
                        Review
                      </Link>
                    </Button>
                    {workflow.submit.allowed && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        aria-label={`Submit for approval: ${name}`}
                        onClick={() => onPropose("submit", invoice.invoiceId)}
                      >
                        <Send aria-hidden /> Submit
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
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
