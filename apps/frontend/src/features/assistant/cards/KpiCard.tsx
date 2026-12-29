import { Link } from "react-router";
import type { KpiCard as Kpi, KpiSource } from "@/types/assistant-chat";
import { formatAmount, formatDateTime } from "@/utils/format";
import { KpiRecordsTable } from "./KpiRecordsTable";
import { KpiTiles, TILE_INTENTS } from "./KpiTiles";

const SCOPE_LABEL: Record<Kpi["scope"], string> = {
  current_upload: "Data scope: the files uploaded in this chat",
  organization: "Data scope: all records of your organization",
};

/** Filters that leave records out, so the heading has to name them. */
const NARROWING = ["Vendor", "Currency"];

function scopeText({ scope, filters }: Kpi): string {
  const narrowed = filters.filter(({ label }) => NARROWING.includes(label));
  if (narrowed.length === 0) return SCOPE_LABEL[scope];
  return [
    SCOPE_LABEL[scope].replace("all records", "records"),
    ...narrowed.map(({ label, value }) => `${label}: ${value}`),
  ].join(". ");
}

const SOURCES: Record<KpiSource, { to: string; label: string }> = {
  reconciliation: { to: "/reconciliation", label: "Open Reconciliation" },
  report_outstanding: {
    to: "/reports?report=outstanding",
    label: "Open Outstanding invoices report",
  },
  vendors: { to: "/vendors", label: "Open Vendors" },
  invoices: { to: "/invoices", label: "Open Invoices" },
  payments: { to: "/payments", label: "Open Payments" },
};

const COUNTED: Record<string, string> = {
  kpi_top_vendors: "approved",
};

/** One figure with everything needed to check it: scope, period, definition and source. */
export function KpiCard({ card, locale }: { card: Kpi; locale: string }) {
  const source = SOURCES[card.source];
  const to =
    card.source === "reconciliation" && card.statementId
      ? `${source.to}/${card.statementId}`
      : source.to;
  const money = (amount: string, currency: string | null) =>
    formatAmount(amount, currency, locale);
  const counted = COUNTED[card.query.intent];
  const tiles = TILE_INTENTS.includes(card.query.intent);

  return (
    <section
      aria-label={card.title}
      className="space-y-3 rounded-lg border bg-card p-3 text-sm"
    >
      <div>
        <p className="font-medium">{card.title}</p>
        <p className="text-xs text-muted-foreground">
          {scopeText(card)}. Period: {card.periodLabel}.
        </p>
      </div>

      {card.rate && (
        <p>
          <span className="text-2xl font-semibold">
            {card.rate.percent ?? "N/A"}
          </span>{" "}
          <span className="text-muted-foreground">
            {card.rate.numerator} of {card.rate.denominator} money-out
            transactions confirmed
          </span>
        </p>
      )}

      {card.availability !== "available" && <p>{card.message}</p>}

      {card.figures.length > 0 &&
        (tiles ? (
          <KpiTiles figures={card.figures} locale={locale} counted={counted} />
        ) : (
          <ul aria-label="Figures" className="divide-y">
            {card.figures.map((figure) => (
              <li
                key={`${figure.label}-${figure.currency}`}
                className="flex flex-wrap justify-between gap-x-3 py-1"
              >
                <span className="min-w-0 break-words">
                  {figure.label}
                  {figure.count !== null && (
                    <span className="text-muted-foreground">
                      {" "}
                      ({figure.count} {counted ? `${counted} ` : ""}
                      {figure.unit}
                      {figure.count === 1 ? "" : "s"})
                    </span>
                  )}
                </span>
                {figure.amount !== null && (
                  <span className="font-medium tabular-nums">
                    {money(figure.amount, figure.currency)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ))}

      {card.changes.length > 0 && (
        <ul aria-label="Change between the periods" className="space-y-1">
          {card.changes.map((change) => (
            <li key={change.currency}>
              Change in {change.currency}:{" "}
              <span className="font-medium tabular-nums">
                {money(change.difference, change.currency)}
              </span>
              <span className="text-muted-foreground">
                {change.percent === null
                  ? " (no percentage: the earlier total is zero)"
                  : ` (${change.percent}%)`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {card.records.length > 0 && (
        <KpiRecordsTable records={card.records} locale={locale} />
      )}
      {card.moreRecords > 0 && (
        <p className="text-xs text-muted-foreground">
          {card.moreRecords} more not listed here.
        </p>
      )}

      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">
          How this is calculated
        </summary>
        <dl className="mt-1 space-y-1">
          <div>
            <dt className="inline font-medium">Definition: </dt>
            <dd className="inline">{card.definition}</dd>
          </div>
          {card.filters.map((filter) => (
            <div key={filter.label}>
              <dt className="inline font-medium">{filter.label}: </dt>
              <dd className="inline">{filter.value}</dd>
            </div>
          ))}
          <div>
            <dt className="inline font-medium">Records read: </dt>
            <dd className="inline">{formatDateTime(card.asOf, locale)}</dd>
          </div>
        </dl>
        {card.notes.length > 0 && (
          <ul className="mt-1 list-disc pl-4">
            {card.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </details>
      <Link className="text-sm underline underline-offset-2" to={to}>
        {source.label}
      </Link>
    </section>
  );
}
