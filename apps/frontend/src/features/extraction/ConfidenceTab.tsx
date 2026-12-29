import type { Extraction } from "@/types/extraction";
import { ConfidencePill } from "./ConfidencePill";
import {
  BAND_LABELS,
  confidenceBand,
  fieldLabel,
  type ConfidenceBand,
  type Thresholds,
} from "./presentation";

const BANDS: ConfidenceBand[] = ["HIGH", "MEDIUM", "LOW", "NONE"];

export function ConfidenceTab({
  extraction,
  thresholds,
}: {
  extraction: Extraction;
  thresholds: Thresholds;
}) {
  const scored = [
    ...extraction.fields.map((field) => ({
      id: field.id,
      label: fieldLabel(field.fieldKey),
      score: field.confidence,
    })),
    ...extraction.lineItems.map((line) => ({
      id: line.id,
      label: `Line ${line.lineNo}`,
      score: line.confidence,
    })),
  ];
  const range: Record<ConfidenceBand, string> = {
    HIGH: `${thresholds.confidenceHigh}% and above`,
    MEDIUM: `${thresholds.confidenceLow}% to below ${thresholds.confidenceHigh}%`,
    LOW: `below ${thresholds.confidenceLow}%`,
    NONE: "no score from the provider",
  };
  const low = scored.filter(
    (item) => confidenceBand(item.score, thresholds) === "LOW",
  );

  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">
        These scores are the extraction provider's own signal about how sure it
        is. They are not a measure of accuracy.
      </p>
      <section aria-label="Score distribution">
        <h3 className="mb-1 font-semibold">Fields and lines by score</h3>
        <dl className="divide-y rounded-lg border">
          {BANDS.map((band) => (
            <div key={band} className="flex justify-between gap-3 p-2">
              <dt>
                {BAND_LABELS[band]}{" "}
                <span className="text-muted-foreground">({range[band]})</span>
              </dt>
              <dd className="tabular-nums">
                {
                  scored.filter(
                    (item) => confidenceBand(item.score, thresholds) === band,
                  ).length
                }
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-label="Below threshold">
        <h3 className="mb-1 font-semibold">
          Below {thresholds.confidenceLow}%
        </h3>
        {low.length === 0 ? (
          <p className="text-muted-foreground">
            No score is below the threshold.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {low.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 p-2">
                <span>{item.label}</span>
                <ConfidencePill score={item.score} thresholds={thresholds} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
