import { MapPin, Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MANDATORY_FIELD_KEYS } from "@/features/review/field-schema";
import type { ExtractedField, Extraction } from "@/types/extraction";
import { formatDateTime } from "@/utils/format";
import { ConfidencePill } from "./ConfidencePill";
import { CorrectionHistory } from "./CorrectionHistory";
import { FieldEditor, type Editing } from "./FieldEditor";
import {
  fieldLabel,
  fieldValueText,
  needsReview,
  sourceLabel,
  type Thresholds,
} from "./presentation";
import type { Selection } from "./sources";
import { useReveal } from "./use-reveal";

export interface RowContext {
  currency: string | null;
  locale: string;
  thresholds: Thresholds;
  selection: Selection | null;
  onSelect: (id: string) => void;
  /** Null when this person or this invoice allows no corrections. */
  editing: Editing | null;
}

/** Selection id of a mandatory field that has no stored row. */
export const missingFieldId = (fieldKey: string) => `missing:${fieldKey}`;

type Props = RowContext & {
  fieldKey: string;
  field?: ExtractedField;
  providerMode: Extraction["providerMode"];
  /** False when no field of the document has a score; that is then said once, above. */
  showConfidence?: boolean;
};

export function FieldRow({
  field,
  fieldKey,
  providerMode,
  currency,
  locale,
  thresholds,
  selection,
  onSelect,
  editing,
  showConfidence = true,
}: Props) {
  const [open, setOpen] = useState(false);
  const id = field?.id ?? missingFieldId(fieldKey);
  const selected = selection?.id === id;
  const ref = useReveal<HTMLLIElement>(
    selected && selection.from === "viewer" ? String(selection.nonce) : null,
  );
  const label = fieldLabel(fieldKey);
  const value = field ? fieldValueText(field, currency, locale) : null;
  const printed =
    field?.rawText &&
    field.rawText !== field.currentValue &&
    field.rawText !== value
      ? field.rawText
      : null;
  const uncertain = !!field && needsReview(field, thresholds);

  return (
    <li
      ref={ref}
      className={`space-y-0.5 px-3 py-2 ${selected ? "bg-primary/10" : ""}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="flex items-center gap-1">
          <span className="font-medium break-words tabular-nums">
            {value ?? "Not read"}
          </span>
          {editing && !open && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Edit ${label}`}
              onClick={() => setOpen(true)}
            >
              <Pencil aria-hidden />
            </Button>
          )}
        </span>
      </div>
      {printed && (
        <p className="text-xs text-muted-foreground">As printed: {printed}</p>
      )}
      {field?.correctedAt && (
        <p className="text-xs text-muted-foreground">
          Original: {field.extractedValue ?? "not read"}
        </p>
      )}
      {field?.reviewedAt && (
        <p className="text-xs text-muted-foreground">
          Reviewed{field.reviewedBy ? ` by ${field.reviewedBy}` : ""} on{" "}
          {formatDateTime(field.reviewedAt, locale)}
        </p>
      )}
      {open && editing && (
        <FieldEditor
          editing={editing}
          fieldKey={fieldKey}
          currentValue={field?.currentValue ?? null}
          reasonRequired={MANDATORY_FIELD_KEYS.includes(fieldKey) || uncertain}
          onClose={() => setOpen(false)}
        />
      )}
      {field && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {showConfidence && (
            <ConfidencePill score={field.confidence} thresholds={thresholds} />
          )}
          <span className="text-muted-foreground">
            {sourceLabel(field.source, providerMode, field.evidence?.origin)}
          </span>
          {field.corrections.length > 0 && (
            <CorrectionHistory
              label={label}
              corrections={field.corrections}
              locale={locale}
            />
          )}
          {field.bbox ? (
            <span className="ml-auto flex items-center gap-2">
              <span className="text-muted-foreground">Page {field.page}</span>
              {/* The visible words are part of the accessible name (WCAG 2.5.3). */}
              <button
                type="button"
                aria-pressed={selected}
                aria-label={`Show source of ${label}`}
                onClick={() => onSelect(field.id)}
                className="inline-flex min-h-6 items-center gap-1 rounded text-primary hover:underline focus-visible:ring-2"
              >
                <MapPin aria-hidden className="size-3.5" />
                Show source
              </button>
            </span>
          ) : (
            <span className="ml-auto text-muted-foreground">
              Source location unavailable
            </span>
          )}
        </div>
      )}
    </li>
  );
}
