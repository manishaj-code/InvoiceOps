import { Loader } from "lucide-react";
import { Link } from "react-router";
import { Money } from "@/components/app/Money";
import { TONE_CLASSES } from "@/components/app/status-tones";
import { Button } from "@/components/ui/button";
import type { Confirmation } from "@/types/assistant-chat";
import { useCardAction } from "../actions-api";

const ASK = {
  submit: { title: "Submit for approval", button: "Confirm submission" },
  approve: { title: "Approve invoice", button: "Confirm approval" },
};

/** Nothing happens until the person confirms; the server checks everything again then. */
export function ConfirmationCard({
  card,
  locale,
}: {
  card: Confirmation;
  locale: string;
}) {
  const { confirm, outcome, running, cancel } = useCardAction(card.token);
  const name = card.invoiceNumber ?? card.fileName;
  const title = `${ASK[card.action].title}: ${name}`;
  const details: [string, string | null][] = [
    ["Vendor", card.vendorName],
    ["Invoice date", card.invoiceDate],
    ["Due date", card.dueDate],
    ["File", card.fileName],
  ];
  return (
    <section
      aria-label={title}
      className="space-y-3 rounded-lg border bg-card p-3 text-sm"
    >
      <p className="font-medium">{title}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Total</dt>
        <dd>
          <Money
            value={card.totalAmount}
            currency={card.currency}
            locale={locale}
          />
        </dd>
        {details.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-all">{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {card.warnings.length > 0 && (
        <ul
          aria-label="Check before confirming"
          className={`list-disc rounded-lg py-2 pr-3 pl-7 ${TONE_CLASSES.warning}`}
        >
          {card.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      <p className="text-muted-foreground">{card.effect}</p>

      {outcome?.status === "done" ? (
        <p role="status" className="font-medium">
          {outcome.message}{" "}
          <Link className="underline" to={`/invoices/${card.invoiceId}`}>
            Open invoice
          </Link>
        </p>
      ) : outcome?.status === "cancelled" ? (
        <p role="status">Cancelled. Nothing was changed.</p>
      ) : (
        <>
          {confirm.isError && (
            <p role="alert" className="text-destructive">
              {confirm.error.message}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={running}
              onClick={() => confirm.mutate({ token: card.token })}
            >
              {running && <Loader aria-hidden className="animate-spin" />}
              {ASK[card.action].button}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={running}
              onClick={cancel}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
