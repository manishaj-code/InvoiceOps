import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "@/services/api";
import type { AssistantAction } from "@/types/assistant";
import type {
  ActionOutcome,
  Confirmation,
  ReconConfirmation,
  ReconTarget,
} from "@/types/assistant-chat";
import { invoiceKeys } from "../invoices/api";
import { saveOutcome, useOutcome } from "./action-outcomes";

export const proposeAction = (action: AssistantAction, invoiceId: string) =>
  api.post<Confirmation>("/assistant/actions/propose", { action, invoiceId });

export const proposeReconciliation = (target: ReconTarget) =>
  api.post<ReconConfirmation>("/assistant/actions/propose", target);

/**
 * The confirm and cancel of one card. Carrying out reads the records again afterwards. The
 * result is stored from the mutation itself, so it is kept when the card is no longer shown.
 */
export function useCardAction(token: string) {
  const queryClient = useQueryClient();
  const mutationKey = ["assistant", "confirm", token];
  const confirm = useMutation({
    mutationKey,
    mutationFn: (body: { token: string; reason?: string }) =>
      api.post<ActionOutcome>("/assistant/actions/confirm", body),
    onSuccess: ({ message }) => saveOutcome(token, { status: "done", message }),
    // Also after a refusal: it usually means the invoice is no longer as shown.
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: ["assistant", "results"],
      });
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
    },
  });
  return {
    confirm,
    outcome: useOutcome(token),
    running: useIsMutating({ mutationKey }) > 0,
    cancel: () => saveOutcome(token, { status: "cancelled" }),
  };
}
