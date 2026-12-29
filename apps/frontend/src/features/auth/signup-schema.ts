import { z } from 'zod';
import { name, newPassword } from '@/features/settings/schemas';

export const signupSchema = z
  .object({
    name,
    organizationName: z
      .string()
      .trim()
      .min(1, 'Enter your organization name')
      .max(120, 'Organization name is too long'),
    email: z.string().trim().pipe(z.email('Enter a valid email address')),
    password: newPassword,
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match',
  });

export type SignupValues = z.infer<typeof signupSchema>;
export type SignupRequest = Omit<SignupValues, 'confirmPassword'>;
