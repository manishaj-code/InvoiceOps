import { History } from "lucide-react";
import { Popover } from "radix-ui";
import type { Correction } from "@/types/extraction";
import { formatDateTime } from "@/utils/format";

export function CorrectionHistory({
  label,
  corrections,
  locale,
}: {
  label: string;
  corrections: Correction[];
  locale: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={`Corrected: history of ${label}`}
        className="inline-flex min-h-6 items-center gap-1 rounded text-warning-ink hover:underline focus-visible:ring-2"
      >
        <History aria-hidden className="size-3.5" />
        Corrected
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={4}
          className="z-50 max-h-72 w-72 overflow-auto rounded-md border bg-popover p-3 text-xs text-popover-foreground shadow-md"
        >
          <ol className="space-y-2">
            {corrections.map((change) => (
              <li key={change.id}>
                <p className="font-medium break-words">
                  {change.previousValue ?? "empty"} →{" "}
                  {change.newValue ?? "empty"}
                </p>
                <p className="text-muted-foreground">
                  {change.userName ?? "A former member"} ·{" "}
                  {formatDateTime(change.createdAt, locale)}
                </p>
                {change.reason && (
                  <p className="break-words">Reason: {change.reason}</p>
                )}
              </li>
            ))}
          </ol>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
