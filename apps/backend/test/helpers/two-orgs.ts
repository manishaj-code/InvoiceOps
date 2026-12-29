// Cross-organization isolation harness, reused by every later backend session.
import { INestApplication } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { hashPassword } from '../../src/common/security/password';

export const TEST_PASSWORD = 'Test#Passw0rd';

export interface TestUser {
  id: string;
  email: string;
}

export interface TestOrg {
  id: string;
  users: Record<Role, TestUser>;
}

async function createOrg(
  prisma: PrismaClient,
  slug: string,
  passwordHash: string,
): Promise<TestOrg> {
  const { id } = await prisma.organization.create({
    data: { name: `Test org ${slug}` },
  });
  const users = {} as Record<Role, TestUser>;
  for (const role of Object.values(Role)) {
    const email = `${role.toLowerCase()}@${slug}.test.invalid`;
    const user = await prisma.user.create({
      data: {
        email,
        name: `${role} ${slug}`,
        passwordHash,
        memberships: { create: { organizationId: id, role } },
      },
    });
    users[role] = { id: user.id, email };
  }
  return { id, users };
}

export async function createTwoOrgs(
  prisma: PrismaClient,
): Promise<{ a: TestOrg; b: TestOrg }> {
  const passwordHash = await hashPassword(TEST_PASSWORD);
  return {
    a: await createOrg(prisma, 'alpha', passwordHash),
    b: await createOrg(prisma, 'bravo', passwordHash),
  };
}

/** Logs in through the API and returns the bearer header value. */
export async function loginAs(
  app: INestApplication<App>,
  user: TestUser,
  password: string = TEST_PASSWORD,
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/auth/login')
    .send({ email: user.email, password })
    .expect(200);
  const body = res.body as { data: { accessToken: string } };
  return `Bearer ${body.data.accessToken}`;
}
