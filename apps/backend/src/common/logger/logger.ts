import pino, { DestinationStream, Logger } from 'pino';

const SENSITIVE_KEYS = [
  'password',
  'passwordHash',
  'passwordEncrypted',
  'EMAIL_INTAKE_ENCRYPTION_KEY',
  'token',
  'accessToken',
  'authorization',
  'cookie',
  'secret',
  'apiKey',
  'DATABASE_URL',
  'DIRECT_URL',
  'JWT_SECRET',
  'INTERNAL_SERVICE_SECRET',
  'SUPABASE_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
];

/** Redacts sensitive keys at the top level and one or two objects deep. */
const redactPaths = SENSITIVE_KEYS.flatMap((key) => [
  key,
  `*.${key}`,
  `*.*.${key}`,
]);

/** Connection strings can appear inside driver error messages. */
export function scrubText(text: string): string {
  return text.replace(/(postgres(?:ql)?:\/\/[^:\s/]+):\S*@/g, '$1:***@');
}

export function createLogger(destination?: DestinationStream): Logger {
  return pino(
    {
      level:
        process.env.LOG_LEVEL ??
        (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
      redact: { paths: redactPaths, censor: '[REDACTED]' },
      base: { service: 'invoiceops-backend' },
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    destination,
  );
}

export const logger = createLogger();
