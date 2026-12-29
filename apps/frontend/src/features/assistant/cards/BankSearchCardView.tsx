import { Money } from "@/components/app/Money";
import { Button } from "@/components/ui/button";
import type { BankRow, BankSearchCard } from "@/types/assistant-chat";
import { enumLabel } from "@/utils/format";
import type { CardActions } from "./CardView";

const DIRECTION = { outgoing: "Money out", incoming: "Money in" };

/** Bank rows that matched a question, with what they add up to in each direction. */
export function BankSearchCardView({
  card,
  actions,
}: {
  card: BankSearchCard;
  actions: CardActions;
}) {
  const pages = Math.ceil(card.total / card.pageSize);
  return (
    <section aria-label={card.title} className="space-y-2 text-sm">
      <p className="font-medium">{card.title}</p>
      <p className="text-xs text-muted-foreground">
        {card.scope === "current_upload"
          ? "Data scope: the bank statement uploaded in this chat"
          : "Data scope: all bank statements of your organization"}
      </p>
      {card.filters.length > 0 && (
        <ul aria-label="Filters applied" className="flex flex-wrap gap-1.5">
          {card.filters.map((filter) => (
            <li key={filter.label} className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {filter.label}: {filter.value}
            </li>
          ))}
        </ul>
      )}
      {card.totals.length > 0 && (
        <ul aria-label="Totals of the matching rows" className="flex flex-wrap gap-x-4">
          {card.totals.map((total) => (
            <li key={`${total.direction}-${total.currency}`}>
              {DIRECTION[total.direction]}{" "}
              <Money value={total.amount} currency={total.currency} locale={actions.locale} />{" "}
              <span className="text-muted-foreground">
                ({total.count} row{total.count === 1 ? "" : "s"})
              </span>
            </li>
          ))}
        </ul>
      )}
      {card.rows.length === 0 ? (
        <p className="rounded-lg bg-muted px-3 py-2">
          {card.total > 0
            ? "There are no more matching rows."
            : "No bank row matches these filters."}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {card.rows.map((row) => (
            <Row key={row.transactionId} row={row} actions={actions} />
          ))}
        </ul>
      )}
      {card.notes.map((note) => (
        <p key={note} className="text-xs text-muted-foreground">
          {note}
        </p>
      ))}
      {pages > 1 && (
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground">
            Page {card.page} of {pages}
          </span>
          {card.page < pages && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!actions.idle}
              onClick={() => actions.onNextBankPage(card.query)}
            >
              Next page
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function Row({ row, actions }: { row: BankRow; actions: CardActions }) {
  return (
    <li className="space-y-1 p-3">
      <div className="flex flex-wrap justify-between gap-2">
        <p className="min-w-0 break-words">
          <span className="text-muted-foreground">{row.date} </span>
          {row.description || row.reference || "No description"}
        </p>
        <p className="font-medium">
          {row.isCredit ? "Received " : ""}
          <Money value={row.amount} currency={row.currency} locale={actions.locale} />
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p className="min-w-0 break-words">
          {enumLabel(row.reconState)}
          {row.reference && ` · Ref ${row.reference}`}
          {row.matched.map(
            (match) =>
              ` · ${match.paymentNumber}${match.invoiceNumbers.length ? ` for ${match.invoiceNumbers.join(", ")}` : ""}`,
          )}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!actions.idle}
          aria-label={`Show the row of ${row.date} for ${row.amount} ${row.currency}`}
          onClick={() => actions.onShowTransaction(row.transactionId)}
        >
          Show
        </Button>
      </div>
    </li>
  );
}