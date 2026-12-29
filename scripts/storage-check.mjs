// Checks: node scripts/storage-check.mjs [objectKey]
// Read-only unless a flag is given: --create-bucket creates the configured bucket
// as PRIVATE when it does not exist; --allow-csv lets an existing bucket accept
// bank statement CSV files (needed by reconciliation imports).
// Reports whether the bucket exists and is private, and (with a key) that the
// object is listed but refused to an unauthenticated request. Also prints the
// clock difference to the database. Never prints keys or signed URLs.
import { StorageClient } from '@supabase/storage-js';
import { PrismaClient } from '@prisma/client';

process.loadEnvFile('.env');
const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
const key =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'invoiceops-documents';
if (!url || !key) throw new Error('SUPABASE_URL and a secret key are required');

const storage = new StorageClient(`${url}/storage/v1`, {
  apikey: key,
  Authorization: `Bearer ${key}`,
});

const MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'text/csv'];

const args = process.argv.slice(2);
if (args.includes('--create-bucket')) {
  const { data: existing } = await storage.getBucket(bucket);
  if (!existing) {
    const { error } = await storage.createBucket(bucket, {
      public: false,
      allowedMimeTypes: MIME_TYPES,
    });
    if (error) throw new Error(`createBucket: ${error.message}`);
    console.log(`Created private bucket "${bucket}"`);
  }
}

if (args.includes('--allow-csv')) {
  const { error } = await storage.updateBucket(bucket, {
    public: false,
    allowedMimeTypes: MIME_TYPES,
  });
  if (error) throw new Error(`updateBucket: ${error.message}`);
  console.log(`Bucket "${bucket}" now accepts CSV files`);
}

const { data: buckets, error: listError } = await storage.listBuckets();
if (listError) throw new Error(`listBuckets: ${listError.message}`);
console.log(
  'Buckets:',
  buckets.map((b) => `${b.name} (${b.public ? 'PUBLIC' : 'private'})`),
);
console.log(
  `Configured bucket "${bucket}":`,
  buckets.some((b) => b.name === bucket) ? 'present' : 'MISSING',
);

const objectKey = args.find((arg) => !arg.startsWith('--'));
if (objectKey) {
  const slash = objectKey.lastIndexOf('/');
  const { data, error } = await storage
    .from(bucket)
    .list(objectKey.slice(0, slash));
  if (error) throw new Error(`list: ${error.message}`);
  const name = objectKey.slice(slash + 1);
  console.log('Object listed:', data.some((item) => item.name === name));
  for (const path of ['object/public', 'object']) {
    const res = await fetch(`${url}/storage/v1/${path}/${bucket}/${objectKey}`);
    console.log(`Unauthenticated GET /${path}:`, res.status);
  }
}

const prisma = new PrismaClient();
try {
  const before = Date.now();
  const [row] = await prisma.$queryRaw`SELECT now() AS now`;
  const local = (before + Date.now()) / 2;
  console.log(
    'DB clock minus local clock (ms):',
    Math.round(row.now.getTime() - local),
  );
} finally {
  await prisma.$disconnect();
}
