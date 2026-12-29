import { Money } from "@/components/app/Money";
import { TONE_CLASSES } from "@/components/app/status-tones";
import { Button } from "@/components/ui/button";
import type { ReconTarget, TransactionRow } from "@/types/assistant-chat";
import { MATCH_LABEL } from "../conversation";

interface Props {
  statementId: string;
  total: number;
  transactions: TransactionRow[];
  locale: string;
  busy: boolean;
  /** Asks for a confirmation card; nothing is changed by the button itself. */
  onPropose: (target: ReconTarget) => void;
}

/** The bank rows that are not fully matched, each with what can be done about it. */
export function TransactionsCard({
  statementId,
  total,
  transactions,
  locale,
  busy,
  onPropose,
}: Props) {
  // A single matched row, shown for "that payment", has nothing left to do.
  const done = transactions.every((row) => row.reconState === "MATCHED");
  const single = transactions.length === 1 ? "Bank row" : "Bank rows";
  const title = done ? single : "Bank rows to handle";
  return (
    <section aria-label={title} className="space-y-2 text-sm">
      <p className="font-medium">{title}</p>
      {total > transactions.length && (
        <p className="text-xs text-muted-foreground">
          Showing {transactions.length} of {total}. The rest are in
          Reconciliation.
        </p>
      )}
      <ul className="divide-y rounded-lg border bg-card">
        {transactions.map((row) => (
          <BankRow
            key={row.transactionId}
            row={row}
            locale={locale}
            busy={busy}
            onPropose={(target) =>
              onPropose({
                ...target,
                statementId,
                transactionId: row.transactionId,
              })
            }
          />
        ))}
      </ul>
      {!done && (
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => onPropose({ action: "run_matching", statementId })}
      >
        Find matches
      </Button>
      )}
    </section>
  );
}

function BankRow({
  row,
  locale,
  busy,
  onPropose,
}: {
  row: TransactionRow;
  locale: string;
  busy: boolean;
  onPropose: (target: Omit<ReconTarget, "statementId">) => void;
}) {
  const money = (value: string | null) => (
    <Money value={value} currency={row.currency} locale={locale} />
  );
  const button = (label: string, target: Omit<ReconTarget, "statementId">) => (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-auto min-h-8 whitespace-normal"
      disabled={busy}
      onClick={() => onPropose(target)}
    >
      {label}
    </Button>
  );
  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap justify-between gap-2">
        <p className="min-w-0 break-words">
          <span className="text-muted-foreground">{row.date} </span>
          {row.description || row.reference || "No description"}
        </p>
        <p className="font-medium">
          {row.isCredit ? "Received " : ""}
          {money(row.amount)}
        </p>
      </div>

      {row.suggestions.map((option) => (
        <div key={option.matchId} className="space-y-1 rounded-lg bg-muted p-2">
          <p>
            {MATCH_LABEL[option.matchClass]}: payment {option.paymentNumber}
            {option.vendorName && ` to ${option.vendorName}`},{" "}
            {money(option.amount)}
          </p>
          <p className="text-xs text-muted-foreground">
            {option.reasons.join(". ")}
          </p>
          <div className="flex flex-wrap gap-2">
            {option.canConfirm &&
              button(`Confirm ${option.paymentNumber}`, {
                action: "confirm_match",
                matchId: option.matchId,
              })}
            {button(`Reject ${option.paymentNumber}`, {
              action: "reject_match",
              matchId: option.matchId,
            })}
          </div>
        </div>
      ))}

      {row.invoiceOptions.map((option) => (
        <div key={option.invoiceId} className="space-y-1">
          <p>
            Approved invoice {option.invoiceNumber ?? "without a number"}
            {option.vendorName && ` from ${option.vendorName}`} owes{" "}
            {money(option.outstanding)}
          </p>
          {button(
            `Record payment for ${option.invoiceNumber ?? "this invoice"}`,
            { action: "record_payment", invoiceId: option.invoiceId },
          )}
        </div>
      ))}

      {row.allocateOptions.map((option) => (
        <div key={`${option.paymentId}:${option.invoiceId}`}>
          {button(
            `Allocate ${option.amount} ${row.currency} of ${option.paymentNumber} to ${option.invoiceNumber ?? "an invoice"}`,
            {
              action: "allocate",
              paymentId: option.paymentId,
              invoiceId: option.invoiceId,
            },
          )}
        </div>
      ))}

      {row.manualOptions.map((option) => (
        <div key={option.paymentId}>
          {button(
            `Match ${option.amount} ${row.currency} to payment ${option.paymentNumber}`,
            { action: "manual_match", paymentId: option.paymentId },
          )}
        </div>
      ))}

      {row.matched.map((match) => (
        <div
          key={match.matchId}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <p>
            Matched to payment {match.paymentNumber}
            {match.invoiceNumbers.length > 0 &&
              ` for ${match.invoiceNumbers.join(", ")}`}
            {match.amount && <>, {money(match.amount)}</>}
          </p>
          {button(`Unmatch ${match.paymentNumber}`, {
            action: "unmatch",
            matchId: match.matchId,
          })}
        </div>
      ))}

      {row.manualReason && (
        <p className={`rounded-lg px-2 py-1 ${TONE_CLASSES.warning}`}>
          {row.manualReason}
        </p>
      )}
    </li>
  );
}
