import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import type { Worklist } from "@/types/worklist";

/**
 * Worked out again each time the screen is opened, so a finished item is gone on return.
 * Under `dashboard`, so money changes refresh it too.
 */
export const useWorklist = () =>
  useQuery({
    queryKey: ["dashboard", "worklist"],
    queryFn: ({ signal }) => api.get<Worklist>("/worklist", { signal }),
    refetchOnMount: "always",
  });
