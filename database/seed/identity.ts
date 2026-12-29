// Demo organization, users, vendors and customers.
import type { Prisma, PrismaClient } from '@prisma/client';
import { normalizeName } from '../../apps/backend/src/common/normalize/identifiers';
import { hashPassword } from '../../apps/backend/src/common/security/password';
import {
  CUSTOMERS,
  DEMO_ORG,
  DEMO_USERS,
  VENDORS,
  VendorSpec,
} from './dataset';
import { DEMO_ORG_ID, seedId } from './support';

export async function seedIdentity(
  prisma: PrismaClient,
  password: string,
  restoreAccounts: boolean,
): Promise<void> {
  await prisma.organization.upsert({
    where: { id: DEMO_ORG_ID },
    update: {},
    create: {
      id: DEMO_ORG_ID,
      name: DEMO_ORG.name,
      baseCurrency: DEMO_ORG.baseCurrency,
      isDemo: true,
    },
  });

  const passwordHash = await hashPassword(password);
  for (const { email, name, role } of DEMO_USERS) {
    const id = seedId(`user:${role}`);
    const restored = {
      passwordHash,
      isActive: true,
      failedLogins: 0,
      lockedUntil: null,
      lastFailedLoginAt: null,
    };
    await prisma.user.upsert({
      where: { email },
      update: restoreAccounts ? restored : {},
      create: { id, email, name, passwordHash },
    });
    const { id: userId } = await prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true },
    });
    await prisma.organizationMember.upsert({
      where: {
        userId_organizationId: { userId, organizationId: DEMO_ORG_ID },
      },
      update: restoreAccounts ? { role, isActive: true } : {},
      create: {
        id: seedId(`member:${role}`),
        userId,
        organizationId: DEMO_ORG_ID,
        role,
      },
    });
  }
}

export async function seedParties(prisma: PrismaClient): Promise<void> {
  const vendors: Prisma.VendorCreateManyInput[] = Object.entries(
    VENDORS as Record<string, VendorSpec>,
  ).map(([key, vendor]) => ({
    id: seedId(`vendor:${key}`),
    organizationId: DEMO_ORG_ID,
    normalizedName: normalizeName(vendor.name),
    isDemo: true,
    ...vendor,
  }));
  await prisma.vendor.createMany({ data: vendors, skipDuplicates: true });

  await prisma.customer.createMany({
    data: Object.entries(CUSTOMERS).map(([key, customer]) => ({
      id: seedId(`customer:${key}`),
      organizationId: DEMO_ORG_ID,
      normalizedName: normalizeName(customer.name),
      ...customer,
    })),
    skipDuplicates: true,
  });
}
