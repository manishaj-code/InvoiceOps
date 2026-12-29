import { PrismaClient } from '@prisma/client';
import { assertTestDatabaseUrl } from '../../../../scripts/test-db-url.cjs';

/** DATABASE_URL_TEST is validated again here: these helpers destroy data. */
function testUrl(): string {
  return assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);
}

export function testSchema(): string {
  return new URL(testUrl()).searchParams.get('schema') ?? 'public';
}

export function createTestPrisma(): PrismaClient {
  return new PrismaClient({ datasources: { db: { url: testUrl() } } });
}

export async function truncateAll(prisma: PrismaClient): Promise<void> {
  const schema = testSchema();
  const tables = await prisma.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname = $1 AND tablename <> '_prisma_migrations'`,
    schema,
  );
  const list = tables.map((t) => `"${schema}"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} CASCADE`);
}
