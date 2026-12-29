// `seed:reset` deletes document rows, so their stored objects go too.
import { StorageClient } from '@supabase/storage-js';
import type { PrismaClient } from '@prisma/client';
import { DEMO_ORG_ID } from './support';

export async function demoStorageKeys(prisma: PrismaClient): Promise<string[]> {
  const documents = await prisma.invoiceDocument.findMany({
    where: { organizationId: DEMO_ORG_ID },
    select: { storageKey: true },
  });
  // The seeded statement has no file; only imported ones are in the bucket (a statement typed in
  // by hand has no file either, so its key is null and there is nothing to delete).
  const statements = await prisma.bankStatement.findMany({
    where: { organizationId: DEMO_ORG_ID, isDemo: false },
    select: { storageKey: true },
  });
  return [...documents, ...statements]
    .map((row) => row.storageKey)
    .filter((key): key is string => key !== null);
}

export async function removeStoredObjects(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      `Supabase is not configured; ${keys.length} stored demo objects remain`,
    );
  }
  const storage = new StorageClient(`${url}/storage/v1`, {
    apikey: key,
    Authorization: `Bearer ${key}`,
  });
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'invoiceops-documents';
  const { error } = await storage.from(bucket).remove(keys);
  if (error) throw new Error(`Storage cleanup failed: ${error.message}`);
}
