/** Under an answer: copy it, or ask again when asking failed. */
import { Check, Copy, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ChatCard } from "@/types/assistant-chat";
import { answerText } from "./card-text";

/** Resolves true when the answer reached the clipboard. */
async function copy(cards: ChatCard[]): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(
      answerText(cards, window.location.origin),
    );
    toast.success("Answer copied.");
    return true;
  } catch {
    // Refused by the browser, or not available outside a secure page.
    toast.error("The answer could not be copied. Select the text instead.");
    return false;
  }
}

export function AnswerActions({
  cards,
  disabled,
  onRetry,
}: {
  cards: ChatCard[];
  disabled: boolean;
  /** Set only on a failed question that can be asked again. */
  onRetry?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return onRetry ? (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={onRetry}
    >
      <RotateCcw aria-hidden /> Try again
    </Button>
  ) : (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label="Copy answer"
      title={copied ? "Copied" : "Copy answer"}
      className="text-muted-foreground hover:text-foreground"
      onClick={() => void copy(cards).then(setCopied)}
    >
      {copied ? (
        <Check aria-hidden className="text-success" />
      ) : (
        <Copy aria-hidden />
      )}
    </Button>
  );
}
