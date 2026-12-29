import { CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportReviewed, useMarkFieldsReviewed } from "@/features/review/api";
import type { Editing } from "./FieldEditor";

/**
 * The one place a person confirms the readings flagged for review. The warnings themselves
 * are listed under Validation (the only source); confirming clears exactly those.
 */
export function ReviewBar({
  editing,
  pending,
}: {
  editing: Editing;
  pending: number;
}) {
  const mark = useMarkFieldsReviewed(editing.invoiceId);
  if (pending === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
      <p className="text-sm">
        {pending === 1 ? "1 reading is" : `${pending} readings are`} waiting for
        review. Check {pending === 1 ? "it" : "them"} against the document, then
        confirm. The details are under Validation.
      </p>
      <Button
        size="sm"
        disabled={mark.isPending}
        onClick={() =>
          mark.mutate(
            { version: editing.version },
            { onSuccess: reportReviewed },
          )
        }
      >
        <CheckCheck aria-hidden />
        Mark as reviewed
      </Button>
    </div>
  );
}
