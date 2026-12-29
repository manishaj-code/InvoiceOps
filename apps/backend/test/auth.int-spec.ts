import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import {
  createTwoOrgs,
  loginAs,
  TEST_PASSWORD,
  TestOrg,
  TestUser,
} from './helpers/two-orgs';

const prisma = createTestPrisma();

interface Body {
  data?: {
    accessToken?: string;
    user?: Record<string, unknown>;
    organization?: { id: string };
    role?: string;
    capabilities?: string[];
  };
  error?: { code: string; message: string };
}

const bodyOf = (res: { body: unknown }) => res.body as Body;

describe('authentication', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await truncateAll(prisma);
    await prisma.$disconnect();
  });

  const login = (email: string, password: string) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password });

  const me = (authorization?: string) => {
    const call = request(app.getHttpServer()).get('/api/auth/me');
    return authorization ? call.set('Authorization', authorization) : call;
  };

  const actions = async (actor: TestUser) =>
    (
      await prisma.auditLog.findMany({
        where: { actorId: actor.id },
        orderBy: { createdAt: 'asc' },
      })
    ).map((row) => row.action);

  it('logs in with a normalised email and returns the profile', async () => {
    const user = a.users[Role.ACCOUNTANT];
    const res = await login(`  ${user.email.toUpperCase()} `, TEST_PASSWORD);
    expect(res.status).toBe(200);
    const data = bodyOf(res).data;
    expect(data?.organization?.id).toBe(a.id);
    expect(data?.role).toBe('ACCOUNTANT');
    expect(data?.capabilities).toContain('invoice.upload');
    expect(data?.capabilities).not.toContain('user.manage');
    expect(data?.user).not.toHaveProperty('passwordHash');

    const profile = await me(`Bearer ${data?.accessToken}`);
    expect(profile.status).toBe(200);
    expect(bodyOf(profile).data?.organization?.id).toBe(a.id);
    expect(await actions(user)).toContain('auth.login');
  });

  it('puts the agreed claims in the token', async () => {
    const user = a.users[Role.ADMIN];
    const token = (await loginAs(app, user)).replace('Bearer ', '');
    const claims = app
      .get(JwtService, { strict: false })
      .decode<Record<string, unknown>>(token);
    expect(claims).toMatchObject({ sub: user.id, orgId: a.id, role: 'ADMIN' });
    expect(claims.jti).toEqual(expect.any(String));
    expect(claims.exp).toEqual(expect.any(Number));
  });

  it('gives the same answer for a bad password and an unknown email', async () => {
    const wrong = await login(a.users[Role.APPROVER].email, 'not-the-password');
    const unknown = await login('nobody@test.invalid', 'not-the-password');
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(bodyOf(wrong).error?.message).toBe(bodyOf(unknown).error?.message);
    expect(await actions(a.users[Role.APPROVER])).toContain(
      'auth.login_failed',
    );
  });

  it('locks after five failures, even for the right password', async () => {
    const user = b.users[Role.ACCOUNTANT];
    for (let i = 0; i < 5; i += 1) await login(user.email, 'wrong-password');
    const locked = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(locked.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
    expect((await login(user.email, TEST_PASSWORD)).status).toBe(401);

    await prisma.user.update({
      where: { id: user.id },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });
    expect((await login(user.email, TEST_PASSWORD)).status).toBe(200);
  });

  it('forgets failures older than the window', async () => {
    const user = b.users[Role.APPROVER];
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLogins: 4,
        lastFailedLoginAt: new Date(Date.now() - 16 * 60_000),
      },
    });
    await login(user.email, 'wrong-password');
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.failedLogins).toBe(1);
    expect(row.lockedUntil).toBeNull();
  });

  it('rejects missing, tampered, expired and foreign-signed tokens', async () => {
    const good = await loginAs(app, a.users[Role.ADMIN]);
    const [header, , signature] = good.replace('Bearer ', '').split('.');
    const forged = Buffer.from(
      JSON.stringify({ sub: a.users[Role.ADMIN].id, orgId: b.id }),
    ).toString('base64url');
    const claims = { sub: a.users[Role.ADMIN].id, orgId: a.id, jti: 'x' };
    // A bare JwtService: the module's default expiresIn conflicts with exp.
    const expired = await new JwtService().signAsync(
      { ...claims, exp: Math.floor(Date.now() / 1000) - 60 },
      { secret: process.env.JWT_SECRET },
    );
    const otherKey = await new JwtService().signAsync(claims, {
      secret: 'another-secret-another-secret-00',
    });

    for (const value of [
      undefined,
      'Bearer not-a-token',
      `Bearer ${header}.${forged}.${signature}`,
      `Bearer ${expired}`,
      `Bearer ${otherKey}`,
    ]) {
      const res = await me(value);
      expect(res.status).toBe(401);
      expect(bodyOf(res).error?.code).toBe('UNAUTHENTICATED');
    }
  });

  it('rejects a validly signed token for an organization without membership', async () => {
    const token = await app
      .get(JwtService, { strict: false })
      .signAsync({ sub: a.users[Role.ADMIN].id, orgId: b.id, jti: 'x' });
    expect((await me(`Bearer ${token}`)).status).toBe(401);
  });

  it('cuts off a deactivated member on the next request', async () => {
    const user = a.users[Role.APPROVER];
    const token = await loginAs(app, user);
    await prisma.organizationMember.updateMany({
      where: { userId: user.id },
      data: { isActive: false },
    });
    expect((await me(token)).status).toBe(401);
    expect((await login(user.email, TEST_PASSWORD)).status).toBe(401);
  });

  it('records sign-out', async () => {
    const user = b.users[Role.ADMIN];
    const token = await loginAs(app, user);
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Authorization', token)
      .expect(200);
    expect(await actions(user)).toContain('auth.logout');
  });

  it('limits login to five attempts a minute per client', async () => {
    const limited = await createTestApp({ rateLimit: true });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await request(limited.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'nobody@test.invalid', password: 'x' });
      statuses.push(res.status);
    }
    await limited.close();
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });
});
