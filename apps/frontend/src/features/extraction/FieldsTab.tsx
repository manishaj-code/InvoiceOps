import { useState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { MANDATORY_FIELD_KEYS } from "@/features/review/field-schema";
import type { Extraction } from "@/types/extraction";
import type { RuleResult } from "@/types/review";
import { FieldEditor, type Editing } from "./FieldEditor";
import { FieldRow, type RowContext } from "./FieldRow";
import { ReviewBar } from "./ReviewBar";
import {
  EDITABLE_FIELD_KEYS,
  FIELD_GROUPS,
  fieldGroup,
  fieldLabel,
} from "./presentation";

/** Adds a value the reader did not find at all. */
function AddField({ editing, keys }: { editing: Editing; keys: string[] }) {
  const [fieldKey, setFieldKey] = useState("");
  return (
    <div className="space-y-2 rounded-lg border border-dashed p-3">
      <NativeSelect
        aria-label="Add a missing field"
        value={fieldKey}
        onChange={(event) => setFieldKey(event.target.value)}
      >
        <option value="">Add a missing field…</option>
        {keys.map((key) => (
          <option key={key} value={key}>
            {fieldLabel(key)}
          </option>
        ))}
      </NativeSelect>
      {fieldKey && (
        <FieldEditor
          key={fieldKey}
          editing={editing}
          fieldKey={fieldKey}
          currentValue={null}
          reasonRequired={false}
          onClose={() => setFieldKey("")}
        />
      )}
    </div>
  );
}

export function FieldsTab({
  extraction,
  issues,
  ...context
}: RowContext & { extraction: Extraction; issues: RuleResult[] }) {
  const present = new Set(extraction.fields.map((field) => field.fieldKey));
  // A mandatory field that is absent is shown, so it can be seen and filled in.
  const missing = MANDATORY_FIELD_KEYS.filter((key) => !present.has(key));
  const rows = [
    ...extraction.fields.map((field) => ({
      field,
      fieldKey: field.fieldKey,
      group: fieldGroup(field.fieldKey),
    })),
    ...missing.map((fieldKey) => ({
      field: undefined,
      fieldKey,
      group: fieldGroup(fieldKey),
    })),
  ];
  // The count comes from validation (rule R001), the single source of what needs review.
  const pendingReview = issues.filter((issue) => issue.code === "R001").length;
  const addable = EDITABLE_FIELD_KEYS.filter(
    (key) => !present.has(key) && !missing.includes(key),
  );

  const scored = extraction.fields.some((field) => field.confidence !== null);

  return (
    <div className="space-y-3">
      {context.editing && (
        <ReviewBar editing={context.editing} pending={pendingReview} />
      )}
      {extraction.fields.length > 0 && !scored && (
        <p className="text-xs text-muted-foreground">
          No confidence scores are available for this document.
        </p>
      )}
      {extraction.fields.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No fields were extracted.
        </p>
      )}
      {FIELD_GROUPS.map((group) => {
        const inGroup = rows.filter((row) => row.group === group);
        if (inGroup.length === 0) return null;
        return (
          <section key={group} aria-label={group}>
            <h3 className="mb-1 text-sm font-semibold">{group}</h3>
            <ul className="divide-y rounded-lg border">
              {inGroup.map(({ field, fieldKey }) => (
                <FieldRow
                  key={fieldKey}
                  field={field}
                  fieldKey={fieldKey}
                  providerMode={extraction.providerMode}
                  showConfidence={scored}
                  {...context}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {context.editing && <AddField editing={context.editing} keys={addable} />}
    </div>
  );
}
