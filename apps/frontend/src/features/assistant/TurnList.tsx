import { cn } from "cn";
import { Bot, User } from "lucide-react";
import type { ReactNode } from "react";
import type { Reader } from "@/types/assistant-chat";
import { AnswerActions } from "./AnswerActions";
import { CardView, type CardActions } from "./cards/CardView";
import type { Turn } from "./turns";

// Groq is the normal reader, so it is not announced on every answer.
const READ_BY: Partial<Record<Reader, string>> = {
  bedrock: "Question read by the language model",
  rules: "Question read by the built-in rules",
};

function Avatar({ user }: { user: boolean }) {
  const Icon = user ? User : Bot;
  return (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
    >
      <Icon className="size-4" />
    </span>
  );
}

/** What was asked and what the assistant answered. A live region, so answers are read out. */
export function TurnList({
  turns,
  actions,
  upload,
  onRetry,
}: {
  turns: Turn[];
  actions: CardActions;
  /** Asks the last, failed question again. */
  onRetry: () => void;
  upload: (turn: Extract<Turn, { role: "upload" }>) => ReactNode;
}) {
  return (
    // The log is a wrapper: `role="log"` on the list itself would strip its list semantics.
    <div role="log" aria-live="polite" aria-label="Questions and answers">
      <ol className="space-y-4">
        {turns.map((turn, position) => {
          if (turn.role === "upload")
            return <li key={turn.id}>{upload(turn)}</li>;
          const user = turn.role === "user";
          return (
            <li
              key={turn.id}
              id={`turn-${turn.id}`}
              className={cn(
                "flex items-start gap-2",
                user && "flex-row-reverse",
              )}
            >
              <Avatar user={user} />
              {turn.role === "user" ? (
                <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">
                  <span className="sr-only">You: </span>
                  {turn.text}
                </p>
              ) : (
                <div className="flex min-w-0 max-w-[92%] flex-1 items-start gap-1">
                  <div className="min-w-0 flex-1 space-y-2">
                    <span className="sr-only">Assistant: </span>
                    {turn.cards.map((card, index) => (
                      <CardView key={index} card={card} actions={actions} />
                    ))}
                    {turn.reader && READ_BY[turn.reader] && (
                      <p className="pl-1 text-xs text-muted-foreground">
                        {READ_BY[turn.reader]}
                      </p>
                    )}
                  </div>
                  <AnswerActions
                    cards={turn.cards}
                    disabled={!actions.idle}
                    // Only the newest turn: asking an older one again would reorder the chat.
                    onRetry={
                      turn.retry && position === turns.length - 1
                        ? onRetry
                        : undefined
                    }
                  />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
