import type { Extraction } from "@/types/extraction";
import type { NormalizeState, ValidationStatus } from "@/types/enums";
import { enumLabel } from "@/utils/format";
import { fieldLabel } from "./presentation";

const NORMALIZATION: Record<NormalizeState, string> = {
  SUCCEEDED: "Normalization applied",
  UNAVAILABLE: "Normalization unavailable: no model is configured",
  FAILED: "Normalization unavailable: the model request failed",
  NOT_RUN: "Normalization not run",
};

function ProviderDetails({ extraction }: { extraction: Extraction }) {
  const { normalize, providerMode, fields } = extraction;
  const demo = providerMode === "DEMO";
  const local = providerMode === "LOCAL";
  const changed = fields.filter(
    (field) => field.transformation || field.evidence?.note,
  );
  const alternatives = fields.filter(
    (field) => field.evidence?.candidates?.length,
  );

  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-medium">
        {demo
          ? "Demo AI adapter – not live AWS"
          : local
            ? "Local processing (no AWS)"
            : "Extraction details"}{" "}
        · {local ? "No model is used" : NORMALIZATION[normalize.state]}
      </summary>
      {local && (
        <p className="mt-2">
          Read on this server without AWS. Values read by OCR are not trusted on
          their score alone: every recognised amount, date, code and identifier
          is marked for review.
        </p>
      )}
      <dl
        hidden={local}
        className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1"
      >
        <dt className="text-muted-foreground">Model</dt>
        <dd className="break-all">{normalize.modelId ?? "Not available"}</dd>
        <dt className="text-muted-foreground">Region</dt>
        <dd>{normalize.region ?? "Not available"}</dd>
        <dt className="text-muted-foreground">Prompt version</dt>
        <dd>{normalize.promptVersion ?? "Not available"}</dd>
      </dl>
      {changed.length > 0 && (
        <>
          <h4 className="mt-3 font-medium">Transformations</h4>
          <ul className="list-disc pl-5">
            {changed.map((field) => (
              <li key={field.id}>
                {fieldLabel(field.fieldKey)}:{" "}
                {[field.transformation, field.evidence?.note]
                  .filter(Boolean)
                  .join(" – ")}
              </li>
            ))}
          </ul>
        </>
      )}
      {alternatives.length > 0 && (
        <>
          <h4 className="mt-3 font-medium">Other readings</h4>
          <ul className="list-disc pl-5">
            {alternatives.map((field) => (
              <li key={field.id}>
                {fieldLabel(field.fieldKey)}:{" "}
                {field.evidence?.candidates?.map((c) => c.rawText).join(", ")}
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

/** Real counts only: what needs a person and what can be traced to the document. */
export function ExtractionSummary({
  extraction,
  validationStatus,
}: {
  extraction: Extraction;
  validationStatus: ValidationStatus | null;
}) {
  const { totalFields, fieldsNeedingReview, fieldsWithoutLocation } =
    extraction.summary;
  return (
    <div className="space-y-2">
      <p
        role="status"
        aria-label="Extraction summary"
        className="text-xs text-muted-foreground"
      >
        {fieldsNeedingReview}{" "}
        {fieldsNeedingReview === 1 ? "field needs" : "fields need"} review ·{" "}
        {totalFields - fieldsWithoutLocation} of {totalFields} fields have a
        source location · Validation:{" "}
        {validationStatus ? enumLabel(validationStatus) : "not run"}
      </p>
      {extraction.pagesComplete === false && (
        <p role="alert" className="text-sm text-warning-ink">
          The provider did not return every page, so values may be missing.
        </p>
      )}
      {extraction.warnings.length > 0 && (
        <ul
          aria-label="Extraction warnings"
          className="list-disc pl-5 text-xs text-warning-ink"
        >
          {extraction.warnings.map((warning, index) => (
            <li key={`${index}-${warning}`}>{warning}</li>
          ))}
        </ul>
      )}
      {extraction.providerMode !== null && (
        <ProviderDetails extraction={extraction} />
      )}
    </div>
  );
}
