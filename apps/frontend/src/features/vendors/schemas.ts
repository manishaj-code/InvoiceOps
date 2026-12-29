/** Mirrors the vendor DTO limits (docs/09); the API checks the GSTIN's form. */
import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max, `At most ${max} characters`);

export const vendorSchema = z.object({
  name: text(200).min(1, 'Enter a name'),
  address: text(500),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  phone: text(40),
  gstin: text(20),
  taxRegNo: text(40),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z]{3})?$/, 'Use a three-letter code such as USD'),
});
