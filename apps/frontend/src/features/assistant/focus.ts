/**
 * What "it" and "that payment" point at, named from the cards already in the chat. Pure: it
 * uses the same ids the next question sends, so the panel cannot show something else.
 */
import type { AssistantInvoice, AssistantRunResult } from "@/types/assistant";
import type { ChatCard } from "@/types/assistant-chat";
import { lastInvoiceIds, lastTransactionIds, type Turn } from "./turns";

export interface FocusInvoice {
  id: string;
  number: string | null;
  vendorName: string | null;
  currency: string | null;
  totalAmount: string | null;
}

export interface FocusTransaction {
  id: string;
  statementId: string | null;
  date: string | null;
  description: string | null;
  currency: string | null;
  amount: string | null;
}

export interface FocusStatement {
  id: string;
  fileName: string;
}

export interface Focus {
  invoices: FocusInvoice[];
  transactions: FocusTransaction[];
  statement: FocusStatement | null;
}

type InvoiceSource = {
  invoiceId: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  currency: string | null;
  totalAmount: string | null;
};

function invoicesOn(card: ChatCard): InvoiceSource[] {
  switch (card.type) {
    case "invoices":
    case "upload_status":
      return card.invoices;
    case "invoice_detail":
      return [card.invoice];
    case "confirmation":
      return [card];
    case "duplicates":
      return card.comparisons.map(({ subject }) => subject);
    case "comparison":
      return card.candidates;
    case "kpi":
      return card.records.flatMap((record) =>
        record.kind === "invoice"
          ? {
              invoiceId: record.id,
              invoiceNumber: record.title,
              vendorName: record.subtitle,
              currency: record.currency,
              totalAmount: record.amount,
            }
          : [],
      );
    default:
      return [];
  }
}

function transactionsOn(card: ChatCard): FocusTransaction[] {
  switch (card.type) {
    case "bank_search":
      return card.rows.map((row) => ({ ...row, id: row.transactionId }));
    case "transactions":
      return card.transactions.map((row) => ({
        ...row,
        id: row.transactionId,
        statementId: card.statementId,
      }));
    case "comparison":
      return [
        {
          ...card.transaction,
          id: card.transaction.transactionId,
          statementId: card.statementId,
        },
      ];
    case "kpi":
      return card.records.flatMap((record) =>
        record.kind === "transaction"
          ? {
              id: record.id,
              statementId: record.statementId,
              date: record.date,
              description: record.title,
              currency: record.currency,
              amount: record.amount,
            }
          : [],
      );
    default:
      return [];
  }
}

const cardsOf = (turns: Turn[]): ChatCard[] =>
  turns.flatMap((turn) => (turn.role === "assistant" ? turn.cards : []));

export function focusOf(
  turns: Turn[],
  run: AssistantRunResult | null,
  uploaded: AssistantInvoice[] = [],
): Focus {
  const cards = cardsOf(turns);
  // Later entries win, so the newest answer names a record.
  const invoices = new Map<string, InvoiceSource>(
    [...uploaded, ...cards.flatMap(invoicesOn)].map((i) => [i.invoiceId, i]),
  );
  const transactions = new Map<string, FocusTransaction>(
    cards.flatMap(transactionsOn).map((row) => [row.id, row]),
  );

  let statement: FocusStatement | null = null;
  if (run?.statement.statementId) {
    statement = {
      id: run.statement.statementId,
      fileName: run.statement.fileName,
    };
  }
  for (const card of cards) {
    if (card.type === "statement")
      statement = { id: card.statementId, fileName: card.fileName };
  }

  return {
    invoices: lastInvoiceIds(turns).map((id) => {
      const known = invoices.get(id);
      return {
        id,
        number: known?.invoiceNumber ?? null,
        vendorName: known?.vendorName ?? null,
        currency: known?.currency ?? null,
        totalAmount: known?.totalAmount ?? null,
      };
    }),
    transactions: lastTransactionIds(turns).map((id) => {
      const known = transactions.get(id);
      return {
        id,
        statementId: known?.statementId ?? null,
        date: known?.date ?? null,
        description: known?.description ?? null,
        currency: known?.currency ?? null,
        amount: known?.amount ?? null,
      };
    }),
    statement,
  };
}
