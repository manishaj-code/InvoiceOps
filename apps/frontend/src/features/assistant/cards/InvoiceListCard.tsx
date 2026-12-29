import { Link } from "react-router";
import { Money } from "@/components/app/Money";
import { Button } from "@/components/ui/button";
import type { ChatCard, DataScope } from "@/types/assistant-chat";
import { InvoiceTable } from "./InvoiceTable";
import type { CardActions } from "./CardView";

const SCOPE_LABEL: Record<DataScope, string> = {
  current_upload: "Data scope: the files uploaded in this chat",
  organization: "Data scope: all records of your organization",
  none: "Data scope: none",
};

/** Invoices with their actions; search results also say what was applied and what it adds up to. */
export function InvoiceListCard({
  card,
  actions,
}: {
  card: Extract<ChatCard, { type: "invoices" }>;
  actions: CardActions;
}) {
  const { search } = card;
  const pages = search ? Math.ceil(search.total / search.pageSize) : 1;
  const total = search?.total ?? card.invoices.length;
  const needsReview = search?.query.status === "needs_review";
  return (
    <section aria-label={card.title} className="space-y-2 text-sm">
      <p className="font-medium">{card.title}</p>
      <p className="text-xs text-muted-foreground">{SCOPE_LABEL[card.scope]}</p>
      {search && search.filters.length > 0 && (
        <ul aria-label="Filters applied" className="flex flex-wrap gap-1.5">
          {search.filters.map((filter) => (
            <li
              key={filter.label}
              className="rounded-full bg-muted px-2 py-0.5 text-xs"
            >
              {filter.label}: {filter.value}
            </li>
          ))}
        </ul>
      )}
      {search && search.totals.length > 0 && (
        <ul
          aria-label="Value of the matching invoices"
          className="flex flex-wrap gap-x-4"
        >
          {search.totals.map((total) => (
            <li key={total.currency}>
              <Money
                value={total.amount}
                currency={total.currency}
                locale={actions.locale}
              />{" "}
              <span className="text-muted-foreground">
                ({total.count} invoice{total.count === 1 ? "" : "s"})
              </span>
            </li>
          ))}
        </ul>
      )}
      {search?.notes.map((note) => (
        <p key={note} className="text-xs text-muted-foreground">
          {note}
        </p>
      ))}
      {card.invoices.length === 0 ? (
        <p className="rounded-lg bg-muted px-3 py-2">
          {search && search.total > 0
            ? "There are no more matching invoices."
            : "No invoice matches these filters."}
        </p>
      ) : (
        <InvoiceTable
          invoices={card.invoices}
          locale={actions.locale}
          busy={!actions.idle}
          onPropose={actions.onPropose}
        />
      )}
      {card.invoices.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-info-soft px-3 py-2">
          <span>
            {needsReview ? "Total pending for review" : "Total"}: {total}{" "}
            invoice
            {total === 1 ? "" : "s"}
          </span>
          <Button size="sm" asChild>
            <Link to={needsReview ? "/reviews" : "/invoices"}>
              {needsReview ? "Go to Review" : "Open invoices"}
            </Link>
          </Button>
        </div>
      )}
      {search && pages > 1 && (
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground">
            Page {search.page} of {pages}
          </span>
          {search.page < pages && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!actions.idle}
              onClick={() => actions.onNextPage(search.query)}
            >
              Next page
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
