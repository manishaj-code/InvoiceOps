/** The records the conversation is about right now, with a way to each of them. */
import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { Money } from "@/components/app/Money";
import { formatDate } from "@/utils/format";
import type { Focus } from "./focus";

/** More than this is a list, not a selection; the rest are only counted. */
const SHOWN = 3;

const linkClass = "font-medium text-primary hover:underline";

function Group({
  title,
  total,
  hint,
  children,
}: {
  title: string;
  total: number;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      <ul className="space-y-1">{children}</ul>
      {total > SHOWN && (
        <p className="text-xs text-muted-foreground">
          and {total - SHOWN} more
        </p>
      )}
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export function FocusPanel({
  focus,
  locale,
}: {
  focus: Focus;
  locale: string;
}) {
  const titleId = useId();
  const { invoices, transactions, statement } = focus;
  if (!invoices.length && !transactions.length && !statement) return null;

  const money = (amount: string | null, currency: string | null) =>
    amount !== null && currency !== null ? (
      <Money value={amount} currency={currency} locale={locale} />
    ) : null;

  return (
    <section aria-labelledby={titleId} className="text-sm">
      <details>
        <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
          <h2 id={titleId} className="inline">
            Selected in this chat
          </h2>
        </summary>
        <div className="mt-2 max-h-40 space-y-3 overflow-y-auto">
          {invoices.length > 0 && (
            <Group
              title={invoices.length === 1 ? "Invoice" : "Invoices"}
              total={invoices.length}
              hint={
                invoices.length === 1
                  ? "“It” and “this invoice” mean this one."
                  : "Name an invoice number to ask about one of them."
              }
            >
              {invoices.slice(0, SHOWN).map((invoice) => (
                <li key={invoice.id} className="break-words">
                  <Link to={`/invoices/${invoice.id}`} className={linkClass}>
                    {invoice.number ?? "Unnumbered invoice"}
                  </Link>
                  {invoice.vendorName && ` · ${invoice.vendorName}`}{" "}
                  {money(invoice.totalAmount, invoice.currency)}
                </li>
              ))}
            </Group>
          )}
          {transactions.length > 0 && (
            <Group
              title={transactions.length === 1 ? "Bank row" : "Bank rows"}
              total={transactions.length}
              hint={
                transactions.length === 1
                  ? "“That payment” means this row."
                  : "Say which row you mean."
              }
            >
              {transactions.slice(0, SHOWN).map((row) => {
                const label = [
                  row.date && formatDate(row.date, locale),
                  row.description,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={row.id} className="break-words">
                    {row.statementId ? (
                      <Link
                        to={`/reconciliation/${row.statementId}`}
                        className={linkClass}
                      >
                        {label || "Bank row"}
                      </Link>
                    ) : (
                      label || "Bank row"
                    )}{" "}
                    {money(row.amount, row.currency)}
                  </li>
                );
              })}
            </Group>
          )}
          {statement && (
            <div className="space-y-1">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Bank statement
              </h3>
              <Link
                to={`/reconciliation/${statement.id}`}
                className={`${linkClass} break-all`}
              >
                {statement.fileName}
              </Link>
            </div>
          )}
        </div>
      </details>
    </section>
  );
}
