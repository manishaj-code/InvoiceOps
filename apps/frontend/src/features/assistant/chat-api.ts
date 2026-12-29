import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "@/services/api";
import type {
  ChatReply,
  ChatRequest,
  HistoryPage,
  Suggestions,
} from "@/types/assistant-chat";

export const useAssistantSuggestions = () =>
  useQuery({
    queryKey: ["assistant", "suggestions"] as const,
    queryFn: ({ signal }) =>
      api.get<Suggestions>("/assistant/suggestions", { signal }),
    staleTime: 60_000,
  });

export const askAssistant = (request: ChatRequest) =>
  api.post<ChatReply>("/assistant/chat", request);

const HISTORY_PAGE_SIZE = 50;

/** Earlier questions, newest first, a page at a time. Read only while the history is open. */
export const useChatHistory = (enabled: boolean) =>
  useInfiniteQuery({
    queryKey: ["assistant", "history"] as const,
    queryFn: ({ pageParam, signal }) =>
      api.get<HistoryPage>("/assistant/history", {
        signal,
        query: { limit: HISTORY_PAGE_SIZE, before: pageParam },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    enabled,
    // A question just asked must show up the next time the history is opened.
    staleTime: 0,
  });

/** Deletes the saved questions and answers of the signed-in user. */
export function useClearHistory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<{ deleted: number }>("/assistant/history"),
    onSuccess: () =>
      queryClient.removeQueries({ queryKey: ["assistant", "history"] }),
  });
}
