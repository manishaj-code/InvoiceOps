// R001: values the reader was unsure of. Values a person typed or confirmed are not scored.
import { failed, passed } from './helpers';
import { FieldInput, MANDATORY_FIELD_KEYS, Rule } from './types';

const MANDATORY: ReadonlySet<string> = new Set(MANDATORY_FIELD_KEYS);

export const isMandatoryFieldKey = (key: string): boolean => MANDATORY.has(key);

/**
 * Why a reading still needs a person, or null. The single definition of "flagged for review":
 * rule R001 reports it and "Mark as reviewed" clears exactly these fields, so the two never
 * disagree. A field a person typed, corrected or marked as reviewed is never flagged.
 */
export function reviewReason(
  field: FieldInput,
  confidenceLow: number,
): string | null {
  if (field.manual || field.reviewed) return null;
  const low =
    field.confidence !== null && Number(field.confidence) < confidenceLow;
  const missing =
    MANDATORY.has(field.fieldKey) &&
    field.confidence === null &&
    !field.exactText;
  if (low) return `confidence ${field.confidence} is below ${confidenceLow}`;
  if (missing) return 'no confidence was reported';
  if (field.reviewRequired) return 'the reading is flagged for review';
  return null;
}

export const confidenceReview: Rule = (input) => {
  const uncertain = input.fields.flatMap((field) => {
    const reason = reviewReason(field, input.settings.confidenceLow);
    if (reason === null) return [];
    return [
      failed('R001', 'WARNING', `${field.fieldKey}: ${reason}`, {
        fieldKey: field.fieldKey,
      }),
    ];
  });
  return uncertain.length
    ? uncertain
    : [passed('R001', 'WARNING', 'No field needs a confidence review')];
};
