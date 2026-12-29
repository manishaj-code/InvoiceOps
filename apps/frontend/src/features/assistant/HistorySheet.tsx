/** Earlier days of the chat, like a conversation list. Choosing one shows it in the chat. */
import { History, Loader, MessageSquare } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useChatHistory } from "./chat-api";
import {
  groupByDay,
  questionTurnId,
  turnsOfDay,
  type HistoryDay,
} from "./history-days";
import type { Turn } from "./turns";

const time = (iso: string, locale: string): string =>
  new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(new Date(iso));

export function HistorySheet({
  open,
  locale,
  onClose,
  onOpen,
}: {
  open: boolean;
  locale: string;
  onClose: () => void;
  /** Receives the chosen day as a conversation, and the turn of the question chosen. */
  onOpen: (turns: Turn[], focusTurnId: string) => void;
}) {
  const history = useChatHistory(open);
  const [opening, setOpening] = useState(false);
  const days = useMemo(
    () =>
      groupByDay(
        history.data?.pages.flatMap((page) => page.entries) ?? [],
        locale,
      ),
    [history.data, locale],
  );

  const choose = async (day: HistoryDay, entryId: string) => {
    setOpening(true);
    try {
      let chosen = day;
      // The newest page may end in the middle of a day; read on until the day is whole.
      if (history.hasNextPage && days[days.length - 1]?.key === day.key) {
        let data = history.data;
        let more: boolean = history.hasNextPage;
        while (more) {
          const next = await history.fetchNextPage();
          data = next.data;
          more = next.hasNextPage;
          const loaded = groupByDay(
            data?.pages.flatMap((page) => page.entries) ?? [],
            locale,
          );
          if (loaded.length > days.length) break;
        }
        chosen =
          groupByDay(
            data?.pages.flatMap((page) => page.entries) ?? [],
            locale,
          ).find((candidate) => candidate.key === day.key) ?? day;
      }
      onOpen(turnsOfDay(chosen), questionTurnId(entryId));
      onClose();
    } finally {
      setOpening(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-sm">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <History aria-hidden className="size-5" /> Chat history
          </SheetTitle>
          <SheetDescription>
            Choose a question to open that day&apos;s chat.
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-5 px-4 pb-6">
          {history.isPending && (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Loader aria-hidden className="size-4 animate-spin" /> Loading…
            </p>
          )}
          {history.isError && (
            <div role="alert" className="space-y-2 text-sm">
              <p>The history could not be loaded.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void history.refetch()}
              >
                Try again
              </Button>
            </div>
          )}
          {history.isSuccess && days.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No questions yet. Ask the assistant something and it will appear
              here.
            </p>
          )}
          {days.map((day) => (
            <section key={day.key} aria-label={day.label} className="space-y-1">
              <h3 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {day.label}
              </h3>
              <ul>
                {day.entries.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      disabled={opening}
                      onClick={() => void choose(day, entry.id)}
                      className="flex w-full items-start gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:opacity-60"
                    >
                      <MessageSquare
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {entry.question}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {time(entry.createdAt, locale)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {history.hasNextPage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
            >
              {history.isFetchingNextPage ? "Loading…" : "Load older"}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
