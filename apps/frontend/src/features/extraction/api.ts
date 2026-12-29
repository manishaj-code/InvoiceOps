import { useQuery } from "@tanstack/react-query";
import { pollInterval } from "@/features/invoices/api";
import { api } from "@/services/api";
import type { ProcessingStatus } from "@/types/enums";
import type { Extraction } from "@/types/extraction";

/** The status is part of the key, so finishing a job fetches the new result. */
export const useExtraction = (invoiceId: string, status: ProcessingStatus) =>
  useQuery({
    queryKey: ["invoices", "extraction", invoiceId, status] as const,
    queryFn: ({ signal }) =>
      api.get<Extraction>(`/invoices/${invoiceId}/extraction`, { signal }),
    refetchInterval: pollInterval(status),
  });
