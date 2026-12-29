import { z } from 'zod';
import { KEY_BYTES } from '../../email-intake/secret-box';
import { deductionRules } from '../../investigator/rules';

const MIN_SECRET_LENGTH = 32;

const booleanString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const integer = (fallback: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: integer(3000, 1, 65535),
    DATABASE_URL: z.string().startsWith('postgresql://'),
    DIRECT_URL: z.string().startsWith('postgresql://').optional(),
    JWT_SECRET: z.string().optional(),
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^\d+[smhd]$/, 'must look like 30m, 1h or 7d')
      .default('1h'),
    SUPABASE_URL: z.url().optional(),
    SUPABASE_SECRET_KEY: z.string().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
    SUPABASE_STORAGE_BUCKET: z.string().default('invoiceops-documents'),
    AI_SERVICE_URL: z.url().default('http://localhost:8000'),
    // yes: AWS pipeline. no: local pipeline. unset: the AI service's own AI_MODE decides.
    AWS_LIVE: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.enum(['yes', 'no']))
      .optional(),
    LOCAL_EXTRACT_TIMEOUT_SECONDS: integer(120, 10, 900),
    INTERNAL_SERVICE_SECRET: z.string().optional(),
    // yes: email intake is shown and runs. no or unset: hidden, routes off, no polling.
    ALLOW_EMAIL_INTAKE: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.enum(['yes', 'no']))
      .optional(),
    // Encrypts stored mailbox passwords (contracts §18). Unset: email intake cannot be set up.
    EMAIL_INTAKE_ENCRYPTION_KEY: z
      .string()
      .refine((value) => Buffer.from(value, 'base64').length === KEY_BYTES, {
        message: 'must be 32 random bytes in base64',
      })
      .optional(),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    MAX_UPLOAD_MB: integer(10, 1, 100),
    // Invoices one AI Assistant run accepts; the hard ceiling is ASSISTANT_HARD_MAX_INVOICES.
    ASSISTANT_MAX_INVOICES: integer(20, 1, 50),
    // How long an assistant confirmation card stays usable.
    ASSISTANT_ACTION_TTL_SECONDS: integer(600, 60, 3600),
    WORKER_ENABLED: booleanString.default(true),
    WORKER_CONCURRENCY: integer(2, 1, 20),
    JOB_MAX_ATTEMPTS: integer(5, 1, 20),
    TEXTRACT_MAX_WAIT_SECONDS: integer(600, 30, 3600),
    // Reconciliation Investigator (docs/35). Empty rules: no deduction is ever assumed.
    INVESTIGATOR_DEDUCTION_RULES: deductionRules,
    INVESTIGATOR_MAX_VENDOR_INVOICES: integer(20, 1, 50),
    INVESTIGATOR_TIME_LIMIT_MS: integer(2000, 100, 30000),
    CONFIDENCE_HIGH: integer(90, 0, 100),
    CONFIDENCE_LOW: integer(70, 0, 100),
  })
  .superRefine((env, ctx) => {
    // Tokens cannot be signed without a strong secret, in any environment.
    const required =
      env.NODE_ENV === 'production'
        ? (['JWT_SECRET', 'INTERNAL_SERVICE_SECRET'] as const)
        : (['JWT_SECRET'] as const);
    for (const key of required) {
      if ((env[key]?.length ?? 0) < MIN_SECRET_LENGTH) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `must be at least ${MIN_SECRET_LENGTH} characters`,
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema> & {
  JWT_SECRET: string;
  /** SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY (first non-empty). */
  SUPABASE_KEY?: string;
};

/** Validates process env at boot. Error messages name variables, never values. */
export function validateEnv(raw: Record<string, unknown>): Env {
  // An empty assignment in .env (`KEY=`) means "not set".
  const present = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== ''),
  );
  const result = envSchema.safeParse(present);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration – ${problems}`);
  }
  const env = result.data;
  return {
    ...env,
    // Presence and length are enforced by the schema refinement above.
    JWT_SECRET: env.JWT_SECRET as string,
    SUPABASE_KEY: env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY,
  };
}
