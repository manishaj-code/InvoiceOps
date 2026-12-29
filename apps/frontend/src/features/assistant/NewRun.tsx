import { useState } from "react";
import { Callout } from "@/components/app/Callout";
import { CardSkeleton } from "@/components/app/skeletons";
import { Button } from "@/components/ui/button";
import { useAssistantLimits } from "./api";
import { Composer } from "./Composer";
import { EMPTY_STAGED, stageFiles, type Staged } from "./file-routing";
import type { StartState } from "./use-assistant-run";

/** Where invoices and an optional bank statement are chosen, checked and sent. */
export function NewRun({
  state,
  onStart,
}: {
  state: StartState;
  onStart: (staged: Staged) => void;
}) {
  const { data: limits, error, refetch } = useAssistantLimits();
  const [staged, setStaged] = useState<Staged>(EMPTY_STAGED);
  const [problems, setProblems] = useState<string[]>([]);

  if (error) {
    return (
      <Callout tone="danger" title="Could not load the assistant settings">
        <p>Unable to verify file limits from the InvoiceOps API.</p>
        <Button
          className="mt-2"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
        >
          Retry
        </Button>
      </Callout>
    );
  }
  if (!limits)
    return <CardSkeleton label="Loading upload settings" lines={3} />;

  return (
    <Composer
      limits={limits}
      staged={staged}
      problems={problems}
      // An upload started from the conversation reports there, not here.
      state={
        staged.invoices.length > 0 || staged.statement
          ? state
          : { phase: "idle" }
      }
      onFiles={(files) => {
        const next = stageFiles(staged, files, limits);
        setStaged(next.staged);
        setProblems(next.problems);
      }}
      onRemoveInvoice={(file) =>
        setStaged({
          ...staged,
          invoices: staged.invoices.filter((f) => f !== file),
        })
      }
      onRemoveStatement={() => setStaged({ ...staged, statement: null })}
      onStart={() => onStart(staged)}
    />
  );
}
