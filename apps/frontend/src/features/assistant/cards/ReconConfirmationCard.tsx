import { Loader } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router";
import { TONE_CLASSES } from "@/components/app/status-tones";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ReconConfirmation } from "@/types/assistant-chat";
import { useCardAction } from "../actions-api";

/** Nothing happens until the person confirms; the server checks everything again then. */
export function ReconConfirmationCard({ card }: { card: ReconConfirmation }) {
  const { confirm, outcome, running, cancel } = useCardAction(card.token);
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const missingReason = card.reasonRequired && !reason.trim();
  return (
    <section
      aria-label={card.title}
      className="space-y-3 rounded-lg border bg-card p-3 text-sm"
    >
      <p className="font-medium">{card.title}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        {card.details.map(({ label, value }) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words">{value || "—"}</dd>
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
          <Link
            className="underline"
            to={`/reconciliation/${card.statementId}`}
          >
            Open statement
          </Link>
        </p>
      ) : outcome?.status === "cancelled" ? (
        <p role="status">Cancelled. Nothing was changed.</p>
      ) : (
        <>
          {card.reasonRequired && (
            <div className="space-y-1">
              <label htmlFor={reasonId}>
                {card.action === "unmatch"
                  ? "Why is this match being reversed?"
                  : "Why is this suggestion wrong?"}
              </label>
              <Input
                id={reasonId}
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          )}
          {confirm.isError && (
            <p role="alert" className="text-destructive">
              {confirm.error.message}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={running || missingReason}
              onClick={() =>
                confirm.mutate({
                  token: card.token,
                  ...(card.reasonRequired && { reason: reason.trim() }),
                })
              }
            >
              {running && <Loader aria-hidden className="animate-spin" />}
              Confirm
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
