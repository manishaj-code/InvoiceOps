import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import type { ReconTarget, StatementSummary } from "@/types/assistant-chat";

interface Props {
  card: StatementSummary;
  busy: boolean;
  /** Asks for a confirmation card; nothing is changed by the button itself. */
  onPropose: (target: ReconTarget) => void;
}

export function StatementCard({ card, busy, onPropose }: Props) {
  const counts: [string, number][] = [
    ["Bank rows", card.transactions],
    ["Matched", card.matched],
    ["Partly matched", card.partiallyMatched],
    ["Suggested", card.suggested],
    ["Unmatched", card.unmatched],
    ["Money received", card.credits],
  ];
  const title = `Bank statement: ${card.fileName}`;
  return (
    <section
      aria-label={title}
      className="space-y-2 rounded-lg border bg-card p-3 text-sm"
    >
      <p className="font-medium break-all">{title}</p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
        {counts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        {card.exactSuggestions > 0 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-auto min-h-8 whitespace-normal"
            disabled={busy}
            onClick={() =>
              onPropose({
                action: "confirm_exact",
                statementId: card.statementId,
              })
            }
          >
            Confirm all exact matches ({card.exactSuggestions})
          </Button>
        )}
        <Link className="underline" to={`/reconciliation/${card.statementId}`}>
          Open in Reconciliation
        </Link>
      </div>
    </section>
  );
}
