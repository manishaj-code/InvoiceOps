import { Money } from "@/components/app/Money";
import type { ReconHistoryCard } from "@/types/assistant-chat";
import { enumLabel } from "@/utils/format";

const on = (at: string | null) => (at ? ` on ${at.slice(0, 10)}` : "");

/** Who confirmed, rejected or reversed each bank match. */
export function ReconHistoryCardView({
  card,
  locale,
}: {
  card: ReconHistoryCard;
  locale: string;
}) {
  return (
    <section aria-label="Reconciliation history" className="space-y-2 text-sm">
      <p className="font-medium">Reconciliation history</p>
      <p className="text-xs text-muted-foreground">
        {card.scope === "current_upload"
          ? "Data scope: the bank statement uploaded in this chat"
          : "Data scope: all bank statements of your organization"}
        {card.total > card.entries.length &&
          ` · showing the newest ${card.entries.length} of ${card.total}`}
      </p>
      <ul className="divide-y rounded-lg border bg-card">
        {card.entries.map((entry) => (
          <li key={entry.matchId} className="space-y-1 p-3 break-words">
            <div className="flex flex-wrap justify-between gap-2">
              <p className="min-w-0">
                <span className="text-muted-foreground">{entry.transactionDate} </span>
                {entry.description || "No description"}
              </p>
              <Money value={entry.amount} currency={entry.currency} locale={locale} />
            </div>
            <p className="text-xs text-muted-foreground">
              {/* A reversed match was confirmed first; both steps are shown. */}
              {entry.status === "REJECTED" ? "Rejected" : "Confirmed"} by{" "}
              {entry.decidedBy ?? "nobody on record"}
              {on(entry.decidedAt)}
              {entry.paymentNumber && ` · ${entry.paymentNumber}`}
              {entry.reversedAt &&
                ` · ${enumLabel("REVERSED")} by ${entry.reversedBy ?? "nobody on record"}${on(entry.reversedAt)}`}
              {entry.reversalReason && ` · Reason: ${entry.reversalReason}`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}