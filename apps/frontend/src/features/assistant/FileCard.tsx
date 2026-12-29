import { FileSpreadsheet, FileText, X } from "lucide-react";
import { Link } from "react-router";
import { StatusChip } from "@/components/app/StatusChip";
import { Button } from "@/components/ui/button";
import type { FileRow } from "./file-rows";

/** One uploaded file: its status, any problem, and what can be done with it. */
export function FileCard({
  row,
  onPreview,
  onRemove,
}: {
  row: FileRow;
  onPreview: () => void;
  onRemove: () => void;
}) {
  const Icon = row.kind === "Bank statement" ? FileSpreadsheet : FileText;
  return (
    <li className="space-y-1 p-2 text-sm">
      <div className="flex items-center gap-2">
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate font-medium" title={row.name}>
          {row.name}
        </p>
        {row.removable && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6 shrink-0"
            aria-label={`Remove from chat ${row.name}`}
            title="Removes it from this chat only. The record stays in InvoiceOps."
            onClick={onRemove}
          >
            <X aria-hidden />
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-6 text-xs">
        <StatusChip status={row.status} label={row.label} tone={row.tone} />
        <span className="text-muted-foreground">{row.kind}</span>
        {row.previewable && (
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={onPreview}
          >
            Preview <span className="sr-only">{row.name}</span>
          </button>
        )}
        {row.invoiceId && (
          <Link
            to={`/invoices/${row.invoiceId}`}
            className="font-medium text-primary hover:underline"
          >
            Open invoice <span className="sr-only">{row.name}</span>
          </Link>
        )}
      </div>
      {row.note && <p className="pl-6 text-xs text-destructive">{row.note}</p>}
    </li>
  );
}
