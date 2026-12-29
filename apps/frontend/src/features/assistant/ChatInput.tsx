/** The message box: several lines, Enter sends, and files can be attached beside it. */
import { Paperclip, SendHorizontal } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { ASSISTANT_ACCEPT } from "./file-routing";
import { MAX_TURN_CHARS } from "./turns";

export function ChatInput({
  pending,
  onSend,
  onFiles,
}: {
  pending: boolean;
  onSend: (question: string) => void;
  onFiles: (files: File[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const send = () => {
    if (!draft.trim() || pending) return;
    onSend(draft);
    setDraft("");
    // The Send button disables itself, which would otherwise drop the keyboard focus.
    box.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // While an input method is composing, Enter picks a word; it must not send.
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return;
    event.preventDefault();
    send();
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="flex items-end gap-2">
        <input
          ref={picker}
          type="file"
          multiple
          accept={ASSISTANT_ACCEPT}
          aria-label="Attach invoices or a bank statement"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            onFiles(Array.from(event.target.files ?? []));
            // Lets the same file be chosen again.
            event.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10 shrink-0"
          aria-label="Attach files"
          title="Attach invoices (PDF, JPG, PNG) or a bank statement CSV"
          onClick={() => picker.current?.click()}
        >
          <Paperclip aria-hidden />
        </Button>
        <textarea
          ref={box}
          rows={1}
          aria-label="Ask the assistant"
          placeholder="Ask a question, for example: Which invoices are overdue?"
          value={draft}
          maxLength={MAX_TURN_CHARS}
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          className="field-sizing-content max-h-40 min-h-10 w-full min-w-0 resize-none rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
        />
        <Button
          type="submit"
          className="h-10 shrink-0 px-4"
          disabled={!draft.trim() || pending}
        >
          <SendHorizontal aria-hidden /> Send
        </Button>
      </div>
    </form>
  );
}
