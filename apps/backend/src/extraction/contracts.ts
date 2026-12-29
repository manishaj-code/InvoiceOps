// The internal AI service contract (contracts §9), mirroring its Pydantic models.
// Responses are validated here so a drifting service fails loudly, not silently.
import { z } from 'zod';

const providerMode = z.enum(['LIVE', 'DEMO', 'LOCAL']);
const bbox = z.object({
  left: z.number(),
  top: z.number(),
  width: z.number(),
  height: z.number(),
});
const confidence = z.number().min(0).max(100).nullable();

export const expenseResultSchema = z.object({
  providerMode,
  pageCount: z.number().int().min(0),
  fields: z.array(
    z.object({
      ref: z.string(),
      fieldKey: z.string().nullable(),
      label: z.string().nullable(),
      rawText: z.string(),
      type: z.string(),
      page: z.number().int().min(1),
      bbox: bbox.nullable(),
      polygon: z.array(z.object({ x: z.number(), y: z.number() })).nullable(),
      confidence,
      currency: z.string().nullable(),
      // Set by the local pipeline: exact PDF text, or text recognised by OCR.
      origin: z.enum(['TEXT_LAYER', 'OCR']).nullish(),
    }),
  ),
  lineItems: z.array(
    z.object({
      lineNo: z.number().int().min(1),
      cells: z.array(
        z.object({
          ref: z.string(),
          type: z.string(),
          rawText: z.string(),
          page: z.number().int().min(1),
          bbox: bbox.nullable(),
          confidence,
          origin: z.enum(['TEXT_LAYER', 'OCR']).nullish(),
        }),
      ),
    }),
  ),
  warnings: z.array(z.string()),
  rawPages: z.array(z.record(z.string(), z.unknown())),
});

export const startJobSchema = z.object({
  providerJobId: z.string().min(1),
  operation: z.string(),
  providerMode,
  stagingKey: z.string().nullable(),
});

export const jobResultSchema = z.object({
  status: z.enum(['IN_PROGRESS', 'SUCCEEDED', 'FAILED', 'PARTIAL_SUCCESS']),
  providerMode,
  complete: z.boolean(),
  warnings: z.array(z.string()),
  mapped: expenseResultSchema.nullable(),
});

export const localExtractionSchema = z.object({
  providerMode: z.literal('LOCAL'),
  engine: z.object({
    name: z.string(),
    version: z.string(),
    ocr: z.string().nullable(),
  }),
  // True only when every page was processed.
  complete: z.boolean(),
  pageCount: z.number().int().min(0),
  warnings: z.array(z.string()),
  mapped: expenseResultSchema,
});

export const normalizeResponseSchema = z.object({
  providerMode,
  // Persisted as received; field-level use arrives with the persistence service.
  normalization: z.looseObject({
    fields: z.array(z.looseObject({ fieldKey: z.string() })),
    meta: z.looseObject({
      modelId: z.string(),
      region: z.string(),
      promptVersion: z.string(),
    }),
  }),
});

/** `POST /internal/bedrock/interpret`: the model picks one of the offered intents. */
export const interpretResponseSchema = z.object({
  providerMode,
  interpretation: z.object({
    intent: z.string().nullable(),
    params: z.record(z.string(), z.string()),
    clarification: z.string().nullable(),
    meta: z.looseObject({ modelId: z.string() }),
  }),
});

export interface InterpretRequest {
  question: string;
  history: { role: 'user' | 'assistant'; text: string }[];
  entities: string[];
  intents: {
    name: string;
    description: string;
    params: Record<string, string>;
  }[];
}

export type InterpretResponse = z.infer<typeof interpretResponseSchema>;

export const aiHealthSchema = z.object({
  mode: z.enum(['live', 'demo', 'local']),
  // Who reads typed questions; absent from an older AI service.
  questionModel: z.enum(['bedrock', 'groq']).nullish(),
});

export type ExpenseResult = z.infer<typeof expenseResultSchema>;
export type LocalExtractionResponse = z.infer<typeof localExtractionSchema>;
export type StartJobResponse = z.infer<typeof startJobSchema>;
export type JobResultResponse = z.infer<typeof jobResultSchema>;
export type NormalizeResponse = z.infer<typeof normalizeResponseSchema>;

export interface NormalizeRequest {
  result: ExpenseResult;
  context: {
    defaultCurrency: string;
    locale: string;
    dateFormatHint: 'DMY' | 'MDY';
  };
}
