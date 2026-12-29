/** Form rules for typed values; they mirror what the API accepts (docs/09). */
import { z } from 'zod';

/** Fields an invoice needs before it can be submitted (contracts §8). */
export const MANDATORY_FIELD_KEYS = [
  'invoice.number',
  'invoice.date',
  'vendor.name',
  'invoice.currency',
  'amount.total',
];

export type FieldKind = 'text' | 'date' | 'currency' | 'amount' | 'rate';

export function fieldKind(fieldKey: string): FieldKind {
  if (fieldKey === 'invoice.date' || fieldKey === 'invoice.dueDate') return 'date';
  if (fieldKey === 'invoice.currency') return 'currency';
  if (fieldKey.startsWith('tax.') && fieldKey.endsWith('.rate')) return 'rate';
  return /^(amount|tax)\./.test(fieldKey) ? 'amount' : 'text';
}

/** Empty is allowed everywhere: it clears the value. */
function decimal(places: number) {
  const pattern = new RegExp(`^(-?\\d+(\\.\\d{1,${places}})?)?$`);
  return z.string().trim().regex(pattern, `Use digits and a dot, at most ${places} decimal places`);
}

const VALUE = {
  text: z.string().trim().max(1000),
  date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Use YYYY-MM-DD'),
  currency: z
    .string()
    .trim()
    .regex(/^([A-Za-z]{3})?$/, 'Use a three-letter currency code'),
  amount: decimal(2),
  rate: decimal(4),
};

export const correctionSchema = (fieldKey: string, reasonRequired: boolean) =>
  z.object({
    value: VALUE[fieldKind(fieldKey)],
    reason: reasonRequired
      ? z.string().trim().min(1, 'Say why this value is changed').max(500)
      : z.string().trim().max(500),
  });

export type CorrectionValues = { value: string; reason: string };

const lineSchema = z
  .object({
    lineId: z.string().optional(),
    description: z.string().trim().max(1000),
    quantity: decimal(4),
    unit: z.string().trim().max(40),
    unitPrice: decimal(4),
    discount: decimal(2),
    taxRate: decimal(4),
    taxAmount: decimal(2),
    lineTotal: decimal(2),
  })
  .refine(
    (line) => Object.entries(line).some(([key, value]) => key !== 'lineId' && value !== ''),
    { message: 'Enter at least one value or remove the line', path: ['description'] },
  );

export const linesSchema = z.object({ lines: z.array(lineSchema) });
export type LinesValues = z.infer<typeof linesSchema>;
