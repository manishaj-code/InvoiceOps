/** The figures of a total or a count as tiles: the first of each currency is the headline. */
import type { KpiCard } from "@/types/assistant-chat";
import { formatMoney } from "@/utils/format";

type Figure = KpiCard["figures"][number];

/** Intents answered by a few tiles; the others (series, rankings) keep their list. */
export const TILE_INTENTS: readonly string[] = [
  "kpi_paid",
  "kpi_overdue",
  "kpi_outstanding",
  "kpi_invoice_totals",
  "kpi_pending_reconciliation",
];

const support = (figure: Figure, counted: string | undefined): string | null =>
  figure.count === null
    ? null
    : `${figure.count} ${counted ? `${counted} ` : ""}${figure.unit}${figure.count === 1 ? "" : "s"}`;

/** Figures of one currency stay together; currencies are never added up. */
function byCurrency(figures: Figure[]): [string | null, Figure[]][] {
  const groups = new Map<string | null, Figure[]>();
  for (const figure of figures) {
    groups.set(figure.currency, [
      ...(groups.get(figure.currency) ?? []),
      figure,
    ]);
  }
  return [...groups.entries()];
}

export function KpiTiles({
  figures,
  locale,
  counted,
}: {
  figures: Figure[];
  locale: string;
  counted?: string;
}) {
  const groups = byCurrency(figures);
  return (
    <div aria-label="Figures" role="group" className="space-y-3">
      {groups.map(([currency, items]) => (
        <div key={currency ?? "none"} className="space-y-1">
          {groups.length > 1 && currency && (
            <p className="text-xs font-medium text-muted-foreground">
              {currency}
            </p>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
            {items.map((figure, index) => (
              <div
                key={figure.label}
                className={
                  index === 0
                    ? "rounded-lg border bg-muted/50 px-3 py-2"
                    : "rounded-lg border px-3 py-2"
                }
              >
                <p className="text-xs text-muted-foreground">{figure.label}</p>
                {figure.amount !== null && (
                  <p
                    className={
                      index === 0
                        ? "text-2xl font-semibold tabular-nums"
                        : "text-lg font-semibold tabular-nums"
                    }
                  >
                    {currency
                      ? formatMoney(figure.amount, currency, locale)
                      : figure.amount}
                  </p>
                )}
                {support(figure, counted) && (
                  <p className="text-xs text-muted-foreground">
                    {support(figure, counted)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
