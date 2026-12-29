// Deductions a payer may take from an invoice (TDS, bank charge, discount).
// They come from configuration only: the investigator never assumes a rate.
import { z } from 'zod';

const DECIMAL = /^\d{1,10}(\.\d{1,4})?$/;

const rule = z.discriminatedUnion('type', [
  z.strictObject({
    name: z.string().trim().min(1).max(60),
    type: z.literal('PERCENT'),
    percent: z.string().regex(DECIMAL),
    appliesTo: z.enum(['BEFORE_TAX', 'TOTAL']),
  }),
  z.strictObject({
    name: z.string().trim().min(1).max(60),
    type: z.literal('UP_TO'),
    maxAmount: z.string().regex(/^\d{1,16}(\.\d{1,2})?$/),
    /** A fixed amount means nothing without its currency. */
    currency: z.string().length(3),
  }),
]);

export type DeductionRule = z.infer<typeof rule>;

/** The env value: a JSON array of rules, or nothing. */
export const deductionRules = z
  .string()
  .default('[]')
  .transform((value, ctx): unknown => {
    try {
      return JSON.parse(value);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'must be a JSON array' });
      return z.NEVER;
    }
  })
  .pipe(z.array(rule).max(20));
