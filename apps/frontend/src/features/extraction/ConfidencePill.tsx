import { StatusChip } from "@/components/app/StatusChip";
import type { Tone } from "@/components/app/status-tones";
import {
  BAND_LABELS,
  confidenceBand,
  scoreText,
  type Thresholds,
} from "./presentation";

const TONES: Record<ReturnType<typeof confidenceBand>, Tone> = {
  HIGH: "success",
  MEDIUM: "warning",
  LOW: "danger",
  NONE: "neutral",
};

/** The provider's own score; the band is spelled out, colour only reinforces it. */
export function ConfidencePill({
  score,
  thresholds,
}: {
  score: number | null;
  thresholds: Thresholds;
}) {
  const band = confidenceBand(score, thresholds);
  return (
    <StatusChip
      tone={TONES[band]}
      label={
        score === null
          ? "Confidence: not available"
          : `${BAND_LABELS[band]} ${scoreText(score)}`
      }
    />
  );
}
