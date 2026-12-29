// Connectivity check: node scripts/db-check.mjs  (reads .env; never prints secrets)
import { PrismaClient } from '@prisma/client';

try {
  process.loadEnvFile('.env');
} catch {
  console.error('No .env found in current directory');
  process.exit(1);
}

// Greedy up to the LAST "@": passwords may contain an unencoded "@".
const redact = (u) => (u ? u.replace(/\/\/([^:/]+):.*@/, '//$1:***@') : '(unset)');
console.log('DATABASE_URL:', redact(process.env.DATABASE_URL));
console.log('DIRECT_URL  :', redact(process.env.DIRECT_URL));

const prisma = new PrismaClient();
try {
  const r = await prisma.$queryRaw`select 1 as ok, current_database() as db, version() as v`;
  console.log('DB OK:', r[0].db, '|', String(r[0].v).split(',')[0]);
} catch (e) {
  console.error('DB CONNECTION FAILED:', String(e.message).split('\n').slice(-3).join(' '));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
