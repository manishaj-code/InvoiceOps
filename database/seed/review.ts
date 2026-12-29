// Runs the real duplicate detection and validation over demo invoices that have
// no validation yet. No result is ever written by hand.
import type { PrismaClient } from '@prisma/client';
import { AuditService } from '../../apps/backend/src/audit/audit.service';
import { DuplicateService } from '../../apps/backend/src/duplicates/duplicate.service';
import type { PrismaService } from '../../apps/backend/src/prisma/prisma.service';
import { TenantPrisma } from '../../apps/backend/src/prisma/tenant-prisma';
import { ValidationService } from '../../apps/backend/src/validation/validation.service';
import { DEMO_ORG_ID } from './support';

/** Parallel validations; each invoice is independent of the others. */
const BATCH = 5;

export async function seedReviewResults(prisma: PrismaClient): Promise<void> {
  // The services use only the client, which PrismaService extends.
  const client = prisma as PrismaService;
  const tenant = new TenantPrisma(client);
  const audit = new AuditService(client, tenant);
  const validation = new ValidationService(tenant, audit);
  const duplicates = new DuplicateService(tenant, audit);

  const pending = await prisma.invoice.findMany({
    where: {
      organizationId: DEMO_ORG_ID,
      processingStatus: 'SUCCEEDED',
      deletedAt: null,
      validations: { none: {} },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });

  // One at a time: two sides of a pair must not be recorded concurrently.
  for (const { id } of pending) await duplicates.detect(DEMO_ORG_ID, id);
  for (let start = 0; start < pending.length; start += BATCH) {
    await Promise.all(
      pending
        .slice(start, start + BATCH)
        .map(({ id }) => validation.run(DEMO_ORG_ID, id, { actorId: null })),
    );
  }
}
