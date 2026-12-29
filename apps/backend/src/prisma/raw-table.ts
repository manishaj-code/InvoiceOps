import { Prisma } from '@prisma/client';

/** Raw SQL is not schema-qualified by Prisma, so name the table explicitly. */
export function rawTable(databaseUrl: string, table: string): Prisma.Sql {
  const schema = new URL(databaseUrl).searchParams.get('schema') ?? 'public';
  if (!/^\w+$/.test(schema) || !/^\w+$/.test(table)) {
    throw new Error('Invalid database identifier');
  }
  return Prisma.raw(`"${schema}"."${table}"`);
}
