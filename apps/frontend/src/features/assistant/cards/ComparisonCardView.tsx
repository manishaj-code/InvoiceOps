import { Check, X } from "lucide-react";
import { Money } from "@/components/app/Money";
import { TONE_CLASSES } from "@/components/app/status-tones";
import { Button } from "@/components/ui/button";
import type {
  ComparisonCandidate,
  ComparisonCard,
  ReconTarget,
} from "@/types/assistant-chat";
import { enumLabel } from "@/utils/format";
import { MATCH_LABEL } from "../conversation";

interface Props {
  card: ComparisonCard;
  locale: string;
  busy: boolean;
  /** Asks for a confirmation card; nothing is changed by the button itself. */
  onPropose: (target: ReconTarget) => void;
}

const CHECK_LABEL: Record<string, string> = {
  currency: "Currency",
  invoiceNumber: "Reference (invoice number)",
  amount: "Amount",
  vendor: "Vendor",
  date: "Date",
};

const nameOf = (invoiceNumber: string | null) =>
  invoiceNumber ?? "the unnumbered invoice";

/** A bank row beside the invoices it could settle, with what differs. */
export function ComparisonCardView({ card, locale, busy, onPropose }: Props) {
  const row = card.transaction;
  const target = {
    statementId: card.statementId,
    transactionId: row.transactionId,
  };
  const money = (value: string | null, currency: string | null) => (
    <Money value={value} currency={currency} locale={locale} />
  );
  return (
    <section aria-label="Comparison" className="space-y-2 text-sm">
      <p className="font-medium">Bank row and invoice side by side</p>
      <div className="rounded-lg border bg-card p-3">
        <p className="break-words">
          <span className="text-muted-foreground">{row.date} </span>
          {row.description || row.reference || "No description"}
        </p>
        <p>
          {row.isCredit ? "Received " : "Paid out "}
          {money(row.amount, row.currency)}
          {row.unmatchedAmount !== row.amount && (
            <>, {money(row.unmatchedAmount, row.currency)} unmatched</>
          )}
          <span className="text-muted-foreground">
            {" "}
            · {enumLabel(row.reconState)}
            {row.reference && ` · Ref ${row.reference}`}
          </span>
        </p>
      </div>

      {card.notes.map((note) => (
        <p key={note} className="text-xs text-muted-foreground">
          {note}
        </p>
      ))}

      {card.candidates.map((candidate) => (
        <Candidate
          key={candidate.invoiceId}
          candidate={candidate}
          rowCurrency={row.currency}
          busy={busy}
          money={money}
          split={card.split !== null}
          onPropose={(action) => onPropose({ ...action, ...target })}
        />
      ))}

      {card.split && (
        <div className="space-y-2 rounded-lg border bg-card p-3">
          <p className="font-medium">
            Proposed split
            {card.split.paymentNumber &&
              ` of payment ${card.split.paymentNumber}`}
          </p>
          <ul>
            {card.split.lines.map((line) => (
              <li key={line.invoiceNumber ?? line.outstanding}>
                {money(line.amount, row.currency)} to{" "}
                {nameOf(line.invoiceNumber)}, which owes{" "}
                {money(line.outstanding, row.currency)}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            Left unallocated: {money(card.split.leftover, row.currency)}
          </p>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() =>
              onPropose({
                action: card.split!.action,
                invoiceIds: card.split!.invoiceIds,
                ...(card.split!.paymentId && {
                  paymentId: card.split!.paymentId,
                }),
                ...target,
              })
            }
          >
            Review this split
          </Button>
        </div>
      )}
    </section>
  );
}

function Candidate({
  candidate,
  rowCurrency,
  split,
  busy,
  money,
  onPropose,
}: {
  candidate: ComparisonCandidate;
  rowCurrency: string;
  split: boolean;
  busy: boolean;
  money: (value: string | null, currency: string | null) => React.ReactNode;
  onPropose: (
    target: Omit<ReconTarget, "statementId" | "transactionId">,
  ) => void;
}) {
  const name = nameOf(candidate.invoiceNumber);
  const button = (
    label: string,
    target: Omit<ReconTarget, "statementId" | "transactionId">,
  ) => (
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
  const figures: [string, React.ReactNode][] = [
    ["Invoice amount", money(candidate.totalAmount, candidate.currency)],
    ["Already allocated", money(candidate.allocatedAmount, candidate.currency)],
    ["Outstanding", money(candidate.outstanding, candidate.currency)],
    [
      "Difference (bank minus outstanding)",
      candidate.difference === null
        ? "Not comparable"
        : money(candidate.difference, rowCurrency),
    ],
    [
      "Proposed allocation",
      candidate.proposed === null
        ? "None"
        : money(candidate.proposed, rowCurrency),
    ],
  ];
  return (
    <article
      aria-label={`Invoice ${name}`}
      className="space-y-2 rounded-lg border bg-card p-3"
    >
      <p className="font-medium break-words">
        {name}
        {candidate.vendorName && ` · ${candidate.vendorName}`}
      </p>
      <p className="text-xs text-muted-foreground">
        {enumLabel(candidate.approvalStatus)} ·{" "}
        {enumLabel(candidate.paymentStatus)} ·{" "}
        {MATCH_LABEL[candidate.matchClass]}
      </p>
      <dl className="space-y-1">
        {figures.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="ml-auto tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {candidate.allocations.length > 0 && (
        <ul aria-label="Existing allocations" className="text-xs">
          {candidate.allocations.map((allocation, index) => (
            <li key={index}>
              {allocation.paymentNumber} on {allocation.date}:{" "}
              {money(allocation.amount, candidate.currency)}
            </li>
          ))}
        </ul>
      )}
      <ul aria-label="Matching reasons" className="space-y-0.5 text-xs">
        {candidate.checks.map((check) => (
          <li key={check.label} className="flex items-start gap-1.5">
            {check.matched ? (
              <Check aria-label="Agrees" className="size-3.5 shrink-0" />
            ) : (
              <X aria-label="Differs" className="size-3.5 shrink-0" />
            )}
            <span className="min-w-0 break-words">
              {CHECK_LABEL[check.label] ?? check.label}: {check.detail}
            </span>
          </li>
        ))}
      </ul>
      {!split && candidate.blocked && (
        <p className={`rounded-lg px-2 py-1 ${TONE_CLASSES.warning}`}>
          {candidate.blocked}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {candidate.canRecord &&
          button(`Record payment for ${name}`, {
            action: "record_payment",
            invoiceId: candidate.invoiceId,
          })}
        {candidate.manualOptions.map((option) => (
          <span key={option.paymentId}>
            {button(
              `Match ${option.amount} ${rowCurrency} to payment ${option.paymentNumber}`,
              {
                action: "manual_match",
                paymentId: option.paymentId,
                invoiceId: candidate.invoiceId,
              },
            )}
          </span>
        ))}
        {candidate.allocate &&
          button(
            `Allocate ${candidate.allocate.amount} ${rowCurrency} of ${candidate.allocate.paymentNumber} to ${name}`,
            {
              action: "allocate",
              paymentId: candidate.allocate.paymentId,
              invoiceId: candidate.invoiceId,
            },
          )}
      </div>
    </article>
  );
}
