import { useQuery } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { api } from "@/services/api";

interface AiProvider {
  mode: "LIVE" | "DEMO" | "LOCAL" | "UNKNOWN";
}

/** Shown only when the server says extraction uses the demo adapter. */
export function AiModeBanner() {
  const { data } = useQuery({
    queryKey: ["ai-provider"],
    queryFn: ({ signal }) =>
      api.get<AiProvider>("/extraction/provider", { signal }),
    staleTime: 60_000,
  });

  if (data?.mode !== "DEMO") return null;
  return (
    <p
      role="note"
      className="flex items-center gap-2 border-b bg-warning-soft px-4 py-1.5 text-xs font-medium text-warning-ink lg:px-6"
    >
      <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
      <strong>Demo AI adapter – not live AWS</strong>
    </p>
  );
}
