/**
 * An answer as plain text, for copying. Amounts are written as the server sent them (currency
 * code and decimal string), and records carry a link to their own screen.
 */
import type { ChatCard } from "@/types/assistant-chat";
import { cardSummary } from "./turns";

type Part = string | number | null | undefined | false;

const line = (...parts: Part[]) =>
  parts
    .filter((p) => p !== null && p !== undefined && p !== false && p !== "")
    .join(" · ");

const money = (amount: string | null, currency: string | null) =>
  amount === null ? null : currency ? `${currency} ${amount}` : amount;

const named = (number: string | null) => number ?? "Unnumbered invoice";

function linesOf(card: ChatCard, origin: string): string[] {
  const invoiceLink = (id: string) => `${origin}/invoices/${id}`;
  const statementLink = (id: string) => `${origin}/reconciliation/${id}`;
  const invoiceLine = (i: {
    invoiceId: string;
    invoiceNumber: string | null;
    vendorName: string | null;
    currency: string | null;
    totalAmount: string | null;
  }) =>
    line(
      named(i.invoiceNumber),
      i.vendorName,
      money(i.totalAmount, i.currency),
      invoiceLink(i.invoiceId),
    );
  const filters = (list: { label: string; value: string }[]) =>
    list.map((f) => `${f.label}: ${f.value}`);

  switch (card.type) {
    case "kpi":
      return [
        line(card.title, card.periodLabel),
        ...filters(card.filters),
        ...(card.message ? [card.message] : []),
        ...card.figures.map((f) =>
          line(
            f.label,
            money(f.amount, f.currency),
            f.count !== null && `${f.count} ${f.unit}(s)`,
          ),
        ),
        ...card.changes.map((c) =>
          line(
            `Change: ${money(c.difference, c.currency)}`,
            c.percent !== null && `${c.percent}%`,
          ),
        ),
        ...(card.rate
          ? [
              line(
                `${card.rate.numerator} of ${card.rate.denominator}`,
                card.rate.percent !== null && `${card.rate.percent}%`,
              ),
            ]
          : []),
        card.definition,
        ...card.notes,
        ...card.records.map((r) =>
          line(
            r.title,
            r.subtitle,
            r.date,
            money(r.amount, r.currency),
            r.invoiceId && invoiceLink(r.invoiceId),
          ),
        ),
        ...(card.moreRecords > 0
          ? [`and ${card.moreRecords} more records`]
          : []),
      ];
    case "invoices":
      return [
        card.title,
        ...filters(card.search?.filters ?? []),
        ...(card.search?.totals.map((t) =>
          line(
            `Total: ${money(t.amount, t.currency)}`,
            `${t.count} invoice(s)`,
          ),
        ) ?? []),
        ...card.invoices.map(invoiceLine),
        ...(card.search?.notes ?? []),
      ];
    case "invoice_detail":
      return [card.answer, invoiceLine(card.invoice)];
    case "bank_search":
      return [
        card.title,
        ...filters(card.filters),
        ...card.totals.map((t) =>
          line(
            `Total ${t.direction}: ${money(t.amount, t.currency)}`,
            `${t.count} row(s)`,
          ),
        ),
        ...card.rows.map((r) =>
          line(
            r.date,
            r.description,
            r.reference,
            money(r.amount, r.currency),
            r.reconState,
            statementLink(r.statementId),
          ),
        ),
        ...card.notes,
      ];
    case "recon_history":
      return [
        cardSummary(card),
        ...card.entries.map((e) =>
          line(
            e.transactionDate,
            e.description,
            money(e.amount, e.currency),
            e.status,
            e.paymentNumber,
            e.decidedBy,
            e.reversalReason,
          ),
        ),
      ];
    case "comparison":
      return [
        line(
          "Bank row",
          card.transaction.date,
          card.transaction.description,
          money(card.transaction.amount, card.transaction.currency),
          statementLink(card.statementId),
        ),
        ...card.candidates.map((c) =>
          line(
            invoiceLine(c),
            c.outstanding !== null &&
              `outstanding ${money(c.outstanding, c.currency)}`,
            c.blocked,
          ),
        ),
        ...card.notes,
      ];
    case "statement":
      return [
        line("Bank statement", card.fileName, statementLink(card.statementId)),
        line(
          `${card.transactions} rows`,
          `${card.matched} matched`,
          `${card.partiallyMatched} partly matched`,
          `${card.suggested} suggested`,
          `${card.unmatched} unmatched`,
          `${card.credits} credits`,
        ),
      ];
    case "transactions":
      return [
        cardSummary(card),
        ...card.transactions.map((r) =>
          line(
            r.date,
            r.description,
            r.reference,
            money(r.amount, r.currency),
            r.reconState,
          ),
        ),
      ];
    case "duplicates":
      return card.comparisons.flatMap(({ subject, matches }) => [
        invoiceLine(subject),
        ...matches.map(
          (m) =>
            `  Possible duplicate: ${line(invoiceLine(m.matched), m.reasons.join(", "))}`,
        ),
      ]);
    case "confirmation":
      return [
        cardSummary(card),
        card.effect,
        ...card.warnings,
        invoiceLine(card),
      ];
    case "recon_confirmation":
      return [
        card.title,
        ...filters(card.details),
        card.effect,
        ...card.warnings,
      ];
    case "definition":
      return [card.title, card.definition, ...card.notes];
    case "upload_status":
      return [
        cardSummary(card),
        ...card.invoices.map((i) =>
          line(i.fileName, i.displayStatus, i.error, invoiceLine(i)),
        ),
      ];
    case "help":
      return [card.title, ...card.questions];
    case "clarification":
      return [card.question, ...card.choices];
    case "text":
    case "download":
      return [cardSummary(card)];
  }
}

export function answerText(cards: ChatCard[], origin: string): string {
  return cards.map((card) => linesOf(card, origin).join("\n")).join("\n\n");
}
