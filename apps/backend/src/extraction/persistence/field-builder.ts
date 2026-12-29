// Builds InvoiceField values from the provider result and the grounded
// normalization. Pure: the same inputs always give the same rows.
import type { FieldSource } from '@prisma/client';
import type { ExpenseResult } from '../contracts';
import {
  fieldGroup,
  isFreeText,
  readValue,
  ReadingContext,
  valueKind,
} from './field-catalogue';
import { Box, unionOnFirstPage } from './geometry';
import type { StoredNormalization } from './normalization.schema';
import { providerFieldSource } from './provider-source';
import type { DateOrder } from './value-parsers';

export interface BuildContext {
  locale: string;
  dateOrder: DateOrder;
  /** Provider confidence below this asks for a person to check the value. */
  confidenceLow: number;
}

export interface BuiltField {
  fieldKey: string;
  group: string;
  rawText: string;
  extractedValue: string | null;
  normalizedValue: string | null;
  currentValue: string | null;
  source: FieldSource;
  confidence: number | null;
  page: number | null;
  bbox: Box | null;
  polygon: { x: number; y: number }[] | null;
  evidence: Evidence;
  transformation: string | null;
  reviewRequired: boolean;
}

export interface Evidence {
  refs: string[];
  /** Other readings the provider returned for the same field. */
  candidates?: { ref: string; rawText: string; confidence: number | null }[];
  derived?: 'union' | 'currencyCode';
  /** How the value was obtained, when every source agrees (local pipeline only). */
  origin?: 'TEXT_LAYER' | 'OCR';
  note?: string;
}

interface Source {
  ref: string;
  rawText: string;
  page: number;
  bbox: Box | null;
  polygon: { x: number; y: number }[] | null;
  confidence: number | null;
  currency: string | null;
  origin?: 'TEXT_LAYER' | 'OCR' | null;
}

/** The origin all sources share, as evidence; nothing when they differ or none is known. */
function sharedOrigin(parts: Source[]): Pick<Evidence, 'origin'> {
  const origins = new Set(parts.map((part) => part.origin ?? null));
  const [only] = origins.size === 1 ? origins : [null];
  return only ? { origin: only } : {};
}

type ProviderField = ExpenseResult['fields'][number];
type Normalized = StoredNormalization['fields'][number];

/** Every citable value of the result: summary fields and line item cells. */
function indexSources(result: ExpenseResult): Map<string, Source> {
  const cells = result.lineItems.flatMap((line) => line.cells);
  return new Map<string, Source>([
    ...result.fields.map((f) => [f.ref, f] as const),
    ...cells.map(
      (c) => [c.ref, { ...c, polygon: null, currency: null }] as const,
    ),
  ]);
}

/** Highest provider confidence first; ties keep document order. */
function byConfidence(fields: ProviderField[]): ProviderField[] {
  return [...fields].sort(
    (a, b) => (b.confidence ?? -1) - (a.confidence ?? -1),
  );
}

function buildField(
  fieldKey: string,
  candidates: ProviderField[],
  normalized: Normalized | undefined,
  sources: Map<string, Source>,
  context: BuildContext,
  providerSource: FieldSource,
): BuiltField | null {
  const [best, ...others] = candidates;
  const cited = (normalized?.sourceRefs ?? [])
    .map((ref) => sources.get(ref))
    .filter((source): source is Source => Boolean(source));
  // A normalised value keeps the location of what it cites, nothing else.
  const used = normalized?.normalizedValue && cited.length ? cited : null;
  const parts = used ?? (best ? [best] : cited);
  if (parts.length === 0) return null;

  const rawText = parts.map((part) => part.rawText).join(' ');
  const reading: ReadingContext = {
    locale: context.locale,
    dateOrder: context.dateOrder,
    currency: parts.find((part) => part.currency)?.currency ?? null,
  };
  const parsed = readValue(fieldKey, rawText, reading);

  // The model's value counts only if it has the type the field requires.
  const proposed = normalized?.normalizedValue
    ? readValue(fieldKey, normalized.normalizedValue, {
        ...reading,
        locale: 'en-US',
      }).value
    : null;
  const flagged = normalized?.reviewRequired ?? false;
  const trusted = flagged ? null : proposed;
  const currentValue = trusted ?? parsed.value;

  const area = unionOnFirstPage(parts);
  const single = parts.length === 1 ? parts[0] : null;
  const confidence = single?.confidence ?? null;
  const disagreement =
    valueKind(fieldKey) !== 'text' &&
    others.some(
      (other) =>
        readValue(fieldKey, other.rawText, reading).value !== parsed.value,
    );
  // OCR misreads digits even when it is confident (about 7% of numbers on clean pages in the
  // spike), so a recognised amount, date, code or identifier is always checked by a person.
  const recognisedValue =
    sharedOrigin(parts).origin === 'OCR' && !isFreeText(fieldKey);
  const uncertain =
    currentValue === null ||
    (trusted === null && parsed.ambiguous) ||
    (confidence !== null && confidence < context.confidenceLow);

  return {
    fieldKey,
    group: fieldGroup(fieldKey),
    rawText,
    extractedValue: parsed.value,
    normalizedValue: normalized?.normalizedValue ?? null,
    currentValue,
    source:
      !best || (trusted !== null && trusted !== parsed.value)
        ? 'BEDROCK'
        : providerSource,
    confidence,
    page: area?.page ?? parts[0].page,
    bbox: area?.bbox ?? null,
    polygon: single?.polygon ?? null,
    evidence: {
      refs: parts.map((part) => part.ref),
      ...sharedOrigin(parts),
      ...(others.length && {
        candidates: others.map(({ ref, rawText: text, confidence: score }) => ({
          ref,
          rawText: text,
          confidence: score,
        })),
      }),
      ...(area?.derived && { derived: 'union' as const }),
      ...(normalized?.note && { note: normalized.note }),
    },
    transformation: normalized?.transformation ?? null,
    reviewRequired: flagged || disagreement || uncertain || recognisedValue,
  };
}

/**
 * Textract reports currency as a code on amounts, not as a field. When all of
 * them agree it becomes invoice.currency, without a location and for review.
 */
function currencyFromAmounts(
  fields: ProviderField[],
  providerSource: FieldSource,
): BuiltField | null {
  const coded = fields.filter((f) => f.fieldKey && f.currency);
  const codes = new Set(coded.map((f) => f.currency as string));
  if (codes.size !== 1) return null;
  const [code] = [...codes];
  return {
    fieldKey: 'invoice.currency',
    group: fieldGroup('invoice.currency'),
    rawText: code,
    extractedValue: code,
    normalizedValue: null,
    currentValue: code,
    source: providerSource,
    confidence: null,
    page: null,
    bbox: null,
    polygon: null,
    evidence: { refs: coded.map((f) => f.ref), derived: 'currencyCode' },
    transformation: 'Currency code reported by the provider on amount fields',
    reviewRequired: true,
  };
}

export function buildFields(
  result: ExpenseResult,
  normalization: StoredNormalization | null,
  context: BuildContext,
): BuiltField[] {
  const sources = indexSources(result);
  const providerSource = providerFieldSource(result.providerMode);
  const candidates = new Map<string, ProviderField[]>();
  for (const field of result.fields) {
    if (!field.fieldKey) continue;
    const list = candidates.get(field.fieldKey) ?? [];
    candidates.set(field.fieldKey, [...list, field]);
  }
  const normalized = new Map(
    (normalization?.fields ?? []).map((f) => [f.fieldKey, f]),
  );

  const keys = new Set([...candidates.keys(), ...normalized.keys()]);
  const built = [...keys]
    .map((key) =>
      buildField(
        key,
        byConfidence(candidates.get(key) ?? []),
        normalized.get(key),
        sources,
        context,
        providerSource,
      ),
    )
    .filter((field): field is BuiltField => field !== null);

  if (!keys.has('invoice.currency')) {
    const derived = currencyFromAmounts(result.fields, providerSource);
    if (derived) built.push(derived);
  }
  return built;
}
