import { cn } from "cn";
import { Bot, User } from "lucide-react";
import { TONE_CLASSES } from "@/components/app/status-tones";
import type { ChatMessage } from "./conversation";

function Bubble({ message }: { message: ChatMessage }) {
  const user = message.role === "user";
  const Icon = user ? User : Bot;
  return (
    <li className={cn("flex items-start gap-2", user && "flex-row-reverse")}>
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
      >
        <Icon className="size-4" />
      </span>
      <p
        className={cn(
          "max-w-[85%] rounded-lg px-3 py-2 text-sm",
          user
            ? "bg-primary text-primary-foreground"
            : message.tone
              ? TONE_CLASSES[message.tone]
              : "bg-muted",
        )}
      >
        <span className="sr-only">{user ? "You: " : "Assistant: "}</span>
        {message.text}
      </p>
    </li>
  );
}

/** A live region, so progress and results are read out as they arrive. */
export function MessageList({
  messages,
  live = true,
}: {
  messages: ChatMessage[];
  /** False inside another live region, which already reads it out. */
  live?: boolean;
}) {
  return (
    // The log is a wrapper: `role="log"` on the list itself would strip its list semantics.
    <div
      role={live ? "log" : undefined}
      aria-live={live ? "polite" : undefined}
      aria-label={live ? "Conversation" : undefined}
    >
      <ol className="space-y-3">
        {messages.map((message) => (
          <Bubble key={message.id} message={message} />
        ))}
      </ol>
    </div>
  );
}
