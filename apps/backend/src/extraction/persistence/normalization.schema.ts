// The parts of the stored NormalizationResult (docs/12) that persistence reads.
import { z } from 'zod';

const text = z.string().nullish();

export const storedNormalizationSchema = z.object({
  fields: z.array(
    z.object({
      fieldKey: z.string(),
      extractedValue: text,
      normalizedValue: text,
      sourceRefs: z.array(z.string()).default([]),
      transformation: text,
      reviewRequired: z.boolean().default(false),
      note: text,
    }),
  ),
  lineItems: z
    .array(
      z.object({
        lineNo: z.number().int(),
        fields: z.record(z.string(), z.string().nullable()).default({}),
        reviewRequired: z.boolean().default(false),
      }),
    )
    .default([]),
  warnings: z.array(z.string()).default([]),
});

export type StoredNormalization = z.infer<typeof storedNormalizationSchema>;
