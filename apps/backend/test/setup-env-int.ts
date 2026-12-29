// Integration tests run the real app against the TEST database only. This must
// execute before AppModule is imported, because env is validated at import time.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { assertTestDatabaseUrl } from '../../../scripts/test-db-url.cjs';

// Assigned by hand: process.loadEnvFile writes to the native environment, which
// Jest's per-file copy of process.env does not reliably see.
try {
  const file = readFileSync(join(__dirname, '../../../.env'), 'utf8');
  for (const [key, value] of Object.entries(parseEnv(file))) {
    process.env[key] ??= value;
  }
} catch {
  // CI may provide variables directly.
}

// Supabase's session pooler accepts 15 clients in total. Prisma's default pool
// (2 × CPUs + 1) can exceed that and fail requests, so each client is capped.
const capped = new URL(assertTestDatabaseUrl(process.env.DATABASE_URL_TEST));
if (!capped.searchParams.has('connection_limit')) {
  capped.searchParams.set('connection_limit', '5');
}
const url = capped.toString();
process.env.DATABASE_URL_TEST = url;
process.env.DATABASE_URL = url;
process.env.DIRECT_URL = url;
process.env.NODE_ENV = 'test';
// The developer's pipeline switch in .env must not decide what is tested: empty means
// unset, and a suite that is about one mode sets it itself.
process.env.AWS_LIVE = '';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.JWT_SECRET = 'test-only-jwt-secret-0123456789abcdef';
process.env.JWT_EXPIRES_IN = '1h';
// Never a real AI service: tests that need one start a fake on this port.
process.env.AI_SERVICE_URL = `http://127.0.0.1:${process.env.FAKE_AI_PORT ?? 18765}`;
process.env.INTERNAL_SERVICE_SECRET = 'test-only-internal-secret-0123456789';
// Server errors are printed, so a failing request can be diagnosed.
process.env.LOG_LEVEL = 'error';
// Tests drive the worker by hand.
process.env.WORKER_ENABLED = 'false';
