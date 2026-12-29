import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';

const prisma = createTestPrisma();

interface Body {
  data?: {
    accessToken: string;
    user: Record<string, unknown>;
    organization: { id: string; name: string; isDemo: boolean };
    role: string;
    capabilities: string[];
  };
  error?: { code: string; message: string };
}

const bodyOf = (res: { body: unknown }) => res.body as Body;

const details = {
  name: '  Asha Rao ',
  email: ' Asha@Acme.Test.Invalid ',
  password: 'Signup#Passw0rd',
  organizationName: '  Acme Traders ',
};

describe('signup', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    await truncateAll(prisma);
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await truncateAll(prisma);
    await prisma.$disconnect();
  });

  const signup = (body: object) =>
    request(app.getHttpServer()).post('/api/auth/signup').send(body);

  it('creates the organization with the user as its admin and signs in', async () => {
    const res = await signup(details);
    expect(res.status).toBe(201);
    const data = bodyOf(res).data!;
    expect(data.user).toMatchObject({
      name: 'Asha Rao',
      email: 'asha@acme.test.invalid',
    });
    expect(data.user).not.toHaveProperty('passwordHash');
    expect(data.organization).toMatchObject({
      name: 'Acme Traders',
      isDemo: false,
    });
    expect(data.role).toBe('ADMIN');
    expect(data.capabilities).toContain('user.manage');

    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${data.accessToken}`);
    expect(me.status).toBe(200);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'asha@acme.test.invalid', password: details.password })
      .expect(200);

    const audit = await prisma.auditLog.findMany({
      where: { organizationId: data.organization.id, action: 'auth.signup' },
    });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain(details.password);
  });

  it('refuses a used email and leaves no orphan organization', async () => {
    const before = await prisma.organization.count();
    const res = await signup({ ...details, organizationName: 'Second Co' });
    expect(res.status).toBe(409);
    expect(bodyOf(res).error?.code).toBe('CONFLICT');
    expect(await prisma.organization.count()).toBe(before);
  });

  it.each([
    ['a short password', { password: 'short' }],
    ['an invalid email', { email: 'not-an-email' }],
    ['a blank name', { name: '   ' }],
    ['a blank organization name', { organizationName: '   ' }],
    ['a chosen role', { role: 'APPROVER' }],
    ['a chosen organization', { organizationId: 'x' }],
  ])('rejects %s', async (_label, change) => {
    const res = await signup({
      ...details,
      email: 'other@acme.test.invalid',
      ...change,
    });
    expect(res.status).toBe(400);
    expect(bodyOf(res).error?.code).toBe('VALIDATION_FAILED');
  });

  it('keeps a new organization isolated from the others', async () => {
    const res = await signup({
      ...details,
      email: 'bilal@other.test.invalid',
      organizationName: 'Other Co',
    });
    const users = await request(app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${bodyOf(res).data!.accessToken}`);
    expect(users.status).toBe(200);
    expect((users.body as { data: unknown[] }).data).toHaveLength(1);
  });

  it('serves the dashboard and main lists to an empty organization', async () => {
    const res = await signup({
      ...details,
      email: 'chen@empty.test.invalid',
      organizationName: 'Empty Co',
    });
    const token = `Bearer ${bodyOf(res).data!.accessToken}`;
    for (const path of [
      'dashboard/summary',
      'dashboard/trends',
      'dashboard/filters',
      'invoices',
      'vendors',
      'payments',
    ]) {
      const page = await request(app.getHttpServer())
        .get(`/api/${path}`)
        .set('Authorization', token);
      expect([path, page.status]).toEqual([path, 200]);
    }
  });

  it('is rate limited', async () => {
    const limited = await createTestApp({ rateLimit: true });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        const res = await request(limited.getHttpServer())
          .post('/api/auth/signup')
          .send({});
        statuses.push(res.status);
      }
      expect(statuses.at(-1)).toBe(429);
    } finally {
      await limited.close();
    }
  });
});
