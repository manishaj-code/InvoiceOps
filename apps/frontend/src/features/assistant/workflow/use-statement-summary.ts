import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import type { StatementDetail } from "@/types/reconciliation";

/** The match counts of the run's bank statement. Keyed under `reconciliation`, so matching
 *  or paying anywhere refreshes it; a role without access simply gets no figure. */
export function useStatementSummary(statementId: string | null) {
  return useQuery({
    queryKey: ["reconciliation", "summary", statementId] as const,
    queryFn: ({ signal }) =>
      api.get<StatementDetail>(`/reconciliation/${statementId}`, {
        query: { pageSize: 1 },
        signal,
      }),
    enabled: statementId !== null,
    retry: false,
    select: (statement) => statement.summary,
  }).data;
}
