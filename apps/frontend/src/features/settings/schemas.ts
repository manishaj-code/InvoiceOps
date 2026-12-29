/** Form rules mirroring the backend DTOs; the API validates again. */
import { z } from 'zod';
import { ROLE_VALUES } from '@/types/enums';
import { TAX_REGIMES } from '@/types/settings';

export const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 128;

export const name = z.string().trim().min(1, 'Enter a name').max(120, 'Name is too long');
export const newPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH, 'Password is too long');

export const createUserSchema = z.object({
  email: z.string().trim().pipe(z.email('Enter a valid email address')),
  name,
  role: z.enum(ROLE_VALUES),
  password: newPassword,
});
export type CreateUserValues = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  name,
  role: z.enum(ROLE_VALUES),
  isActive: z.boolean(),
});
export type UpdateUserValues = z.infer<typeof updateUserSchema>;

export const profileSchema = z.object({ name });
export type ProfileValues = z.infer<typeof profileSchema>;

export const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword,
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match',
  });
export type PasswordValues = z.infer<typeof passwordSchema>;

const integer = (min: number, max: number) =>
  z
    .number(`Enter a whole number from ${min} to ${max}`)
    .int(`Enter a whole number from ${min} to ${max}`)
    .min(min, `Enter a whole number from ${min} to ${max}`)
    .max(max, `Enter a whole number from ${min} to ${max}`);

export const organizationSchema = z
  .object({
    baseCurrency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, 'Enter a 3-letter currency code'),
    locale: z
      .string()
      .trim()
      .regex(/^[a-z]{2,3}(-[A-Z]{2})?$/, 'Use a locale such as en-US'),
    moneyScale: integer(0, 2),
    roundingTolerance: z
      .string()
      .trim()
      .regex(/^\d{1,4}(\.\d{1,4})?$/, 'Enter a number from 0 to 9999.9999'),
    confidenceHigh: integer(0, 100),
    confidenceLow: integer(0, 100),
    dateToleranceDays: integer(0, 60),
    requireSegregation: z.boolean(),
    requireLineItems: z.boolean(),
    taxRegime: z.enum(TAX_REGIMES),
  })
  .refine((values) => values.confidenceLow <= values.confidenceHigh, {
    path: ['confidenceLow'],
    message: 'Cannot be greater than the high threshold',
  });
export type OrganizationValues = z.infer<typeof organizationSchema>;
