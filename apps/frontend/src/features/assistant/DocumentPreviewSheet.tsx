/** A side panel with what was read from one invoice, and the original document on request. */
import { Link } from "react-router";
import { ErrorState, LoadingState } from "@/components/QueryState";
import { FactList } from "@/components/app/FactList";
import { Money } from "@/components/app/Money";
import { StatusChip } from "@/components/app/StatusChip";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useInvoice } from "@/features/invoices/api";
import { DocumentPanel } from "@/features/invoices/detail/DocumentPanel";
import type { AssistantInvoice } from "@/types/assistant";
import { formatDate } from "@/utils/format";

function Original({ invoiceId }: { invoiceId: string }) {
  const invoice = useInvoice(invoiceId);
  if (invoice.error)
    return (
      <ErrorState
        error={invoice.error}
        onRetry={() => void invoice.refetch()}
      />
    );
  if (!invoice.data) return <LoadingState label="Loading the document" />;
  return <DocumentPanel invoice={invoice.data} />;
}

const dateOrDash = (date: string | null, locale: string) =>
  date ? formatDate(date, locale) : "—";
const text = (value: string | null) => value ?? "—";

function Details({
  invoice,
  locale,
}: {
  invoice: AssistantInvoice;
  locale: string;
}) {
  return (
    <div className="space-y-4">
      <FactList
        label="Extracted details"
        columns={2}
        facts={[
          { label: "Invoice number", value: text(invoice.invoiceNumber) },
          { label: "Vendor", value: text(invoice.vendorName) },
          {
            label: "Invoice date",
            value: dateOrDash(invoice.invoiceDate, locale),
          },
          { label: "Due date", value: dateOrDash(invoice.dueDate, locale) },
          { label: "Currency", value: text(invoice.currency) },
          {
            label: "Total",
            value: (
              <Money
                value={invoice.totalAmount}
                currency={invoice.currency}
                locale={locale}
              />
            ),
          },
          {
            label: "Status",
            value: <StatusChip status={invoice.displayStatus} />,
          },
          { label: "Validation", value: text(invoice.validationStatus) },
        ]}
      />
      {invoice.issues.length > 0 ? (
        <section aria-label="Validation issues" className="space-y-2">
          <h3 className="text-sm font-semibold">Validation issues</h3>
          <ul className="space-y-1 text-sm">
            {invoice.issues.map((issue) => (
              <li
                key={`${issue.code}-${issue.message}`}
                className="rounded-md bg-muted px-3 py-2"
              >
                {issue.message}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          No validation issues were found.
        </p>
      )}
    </div>
  );
}

export function DocumentPreviewSheet({
  invoice,
  locale,
  onClose,
  initialTab = "details",
}: {
  invoice: AssistantInvoice | null;
  locale: string;
  onClose: () => void;
  initialTab?: "details" | "document";
}) {
  return (
    <Sheet open={invoice !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-xl">
        {invoice && (
          <>
            <SheetHeader>
              <SheetTitle>
                {invoice.invoiceNumber ?? invoice.fileName}
              </SheetTitle>
              <SheetDescription>{invoice.fileName}</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-4">
              <Tabs defaultValue={initialTab}>
                <TabsList>
                  <TabsTrigger value="details">Extracted details</TabsTrigger>
                  <TabsTrigger value="document">Document</TabsTrigger>
                </TabsList>
                <TabsContent value="details" className="pt-3">
                  <Details invoice={invoice} locale={locale} />
                </TabsContent>
                <TabsContent value="document" className="pt-3">
                  {/* Mounted only when opened: viewing the original is recorded in the audit history. */}
                  <Original invoiceId={invoice.invoiceId} />
                </TabsContent>
              </Tabs>
              <Link
                to={`/invoices/${invoice.invoiceId}`}
                className="text-sm font-medium text-primary hover:underline"
              >
                Open full invoice
              </Link>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
