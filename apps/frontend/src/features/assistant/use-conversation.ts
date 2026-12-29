import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantAction, AssistantRunResult } from "@/types/assistant";
import type { ChatCard, ReconTarget } from "@/types/assistant-chat";
import { ApiError } from "@/services/api";
import { proposeAction, proposeReconciliation } from "./actions-api";
import type { RunRef } from "./api";
import { askAssistant } from "./chat-api";
import { loadTurns, saveTurns } from "./chat-storage";
import type { RunOwner } from "./run-storage";
import {
  historyOf,
  lastInvoiceIds,
  lastQuery,
  lastTransactionIds,
  type AskedFrom,
  type Turn,
} from "./turns";

/** A refusal would be refused again; a network fault, a timeout or a server error may not. */
const canRetry = (error: unknown) =>
  !(error instanceof ApiError) ||
  error.status >= 500 ||
  error.status === 408 ||
  error.status === 429;

/** Questions and answers of this tab. The server keeps no conversation. */
export function useConversation(owner: RunOwner, run: RunRef | null) {
  const [turns, setTurns] = useState<Turn[]>(() => loadTurns(owner));
  const [pending, setPending] = useState(false);
  const counter = useRef(0);
  const busy = useRef(false);

  useEffect(() => saveTurns(owner, turns), [owner, turns]);

  const nextId = () => `t${Date.now()}-${counter.current++}`;

  /** Asks after `base`, the turns that stay in the chat. */
  const ask = useCallback(
    async (base: Turn[], text: string, from: AskedFrom) => {
      const message = text.trim();
      // One question at a time: a double click must not ask twice.
      if (!message || busy.current) return;
      busy.current = true;
      setPending(true);
      const history = historyOf(base);
      const previous = lastQuery(base);
      const selected = from.invoiceId ? [from.invoiceId] : lastInvoiceIds(base);
      const rows = from.transactionId
        ? [from.transactionId]
        : lastTransactionIds(base);
      setTurns([...base, { id: nextId(), role: "user", text: message }]);
      try {
        const reply = await askAssistant({
          // Typed line breaks are for reading; the server reads one line.
          message: message.replace(/\s+/g, " "),
          context: {
            invoiceIds:
              run && run.invoiceIds.length > 0
                ? [...run.invoiceIds]
                : undefined,
            statementId: run?.statementId ?? undefined,
            history,
            kpi: previous.kpi?.query,
            search: from.search ?? previous.search,
            bankSearch: from.bankSearch ?? previous.bankSearch,
            selectedTransactionIds: rows.length > 0 ? rows : undefined,
            selectedInvoiceIds: selected.length > 0 ? selected : undefined,
          },
        });
        setTurns((previous) => [
          ...previous,
          {
            id: nextId(),
            role: "assistant",
            cards: reply.cards,
            reader: reply.interpreter.kind,
          },
        ]);
      } catch (error) {
        setTurns((previous) => [
          ...previous,
          {
            id: nextId(),
            role: "assistant",
            cards: [
              {
                type: "text",
                tone: "warning",
                text: `I could not answer that: ${(error as Error).message}`,
              },
            ],
            reader: null,
            retry: canRetry(error) ? { question: message, from } : undefined,
          },
        ]);
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [run],
  );

  const send = useCallback(
    (text: string, from: AskedFrom = {}) => ask(turns, text, from),
    [ask, turns],
  );

  /** The failed question and its error are replaced by the new attempt. */
  const retry = useCallback(() => {
    const failed = turns.at(-1);
    if (failed?.role !== "assistant" || !failed.retry) return;
    void ask(turns.slice(0, -2), failed.retry.question, failed.retry.from);
  }, [ask, turns]);

  /** A button on a card: ask for the confirmation card. Nothing is changed. */
  const confirmationFor = useCallback(async (ask: () => Promise<ChatCard>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    let card: ChatCard;
    try {
      card = await ask();
    } catch (error) {
      card = { type: "text", tone: "warning", text: (error as Error).message };
    }
    setTurns((previous) => [
      ...previous,
      { id: nextId(), role: "assistant", cards: [card], reader: null },
    ]);
    busy.current = false;
    setPending(false);
  }, []);

  const propose = useCallback(
    (action: AssistantAction, invoiceId: string) =>
      confirmationFor(async () => ({
        type: "confirmation",
        ...(await proposeAction(action, invoiceId)),
      })),
    [confirmationFor],
  );

  const proposeRecon = useCallback(
    (target: ReconTarget) =>
      confirmationFor(async () => ({
        type: "recon_confirmation",
        ...(await proposeReconciliation(target)),
      })),
    [confirmationFor],
  );

  const addUpload = useCallback(
    (batch: AssistantRunResult) =>
      setTurns((previous) => [
        ...previous,
        { id: nextId(), role: "upload", batch },
      ]),
    [],
  );

  const clear = useCallback(() => setTurns([]), []);

  /** Shows an earlier conversation in the chat. Not while a question is being answered. */
  const open = useCallback((earlier: Turn[]) => {
    if (!busy.current) setTurns(earlier);
  }, []);

  return {
    turns,
    pending,
    send,
    retry,
    propose,
    proposeRecon,
    addUpload,
    clear,
    open,
  };
}
