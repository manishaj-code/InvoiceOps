// Applies migrations to the TEST database only (contracts §4).
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertTestDatabaseUrl } from './test-db-url.cjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
try {
  process.loadEnvFile(join(root, '.env'));
} catch {
  // CI may provide variables directly.
}

const url = assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);
const result = spawnSync(
  'npx prisma migrate deploy --schema database/prisma/schema.prisma',
  {
    cwd: root,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
  },
);
process.exit(result.status ?? 1);
