// `npm run seed` / `npm run seed:reset`
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { countDemoRows, DEFAULT_DEMO_PASSWORD, seedDemo } from './seed';
import { DEMO_USERS } from './dataset';
import { demoStorageKeys, removeStoredObjects } from './storage-cleanup';

async function main(): Promise<void> {
  try {
    process.loadEnvFile(join(__dirname, '../../.env'));
  } catch {
    // The variables may already be provided by the environment.
  }

  const reset = process.argv.includes('--reset');
  const password = process.env.SEED_DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD;
  const prisma = new PrismaClient();
  try {
    // Collected first: the reset deletes the rows that name the objects.
    const storedKeys = reset ? await demoStorageKeys(prisma) : [];
    await seedDemo(prisma, { password, reset });
    await removeStoredObjects(storedKeys);
    const counts = await countDemoRows(prisma);
    process.stdout.write(
      `${reset ? 'Reset and seeded' : 'Seeded'} the demo organization\n` +
        `${JSON.stringify(counts)}\n` +
        `Demo logins (demo only): ${DEMO_USERS.map((u) => u.email).join(', ')}\n` +
        (password === DEFAULT_DEMO_PASSWORD
          ? `Password: ${DEFAULT_DEMO_PASSWORD}\n`
          : 'Password: value of SEED_DEMO_PASSWORD\n'),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Seed failed: ${String(error)}\n`);
  process.exitCode = 1;
});
