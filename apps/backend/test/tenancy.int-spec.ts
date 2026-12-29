// Users/organization endpoints and the organization-scoped Prisma client.
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuditService } from '../src/audit/audit.service';
import { withOrg } from '../src/prisma/tenant-prisma';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

interface UserRow {
  id: string;
  email: string;
  isActive: boolean;
}

interface Body<T> {
  data: T;
  meta: { page: number; pageSize: number; total: number };
  error: { code: string };
}

const bodyOf = <T = Record<string, unknown>>(res: { body: unknown }) =>
  res.body as Body<T>;

describe('users, organization and tenant isolation', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let adminA: string;
  let adminB: string;

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    adminA = await loginAs(app, a.users[Role.ADMIN]);
    adminB = await loginAs(app, b.users[Role.ADMIN]);
  });

  afterAll(async () => {
    await app.close();
    await truncateAll(prisma);
    await prisma.$disconnect();
  });

  const api = () => request(app.getHttpServer());

  it('denies user and organization management to other roles', async () => {
    for (const role of [Role.ACCOUNTANT, Role.APPROVER]) {
      const token = await loginAs(app, a.users[role]);
      for (const call of [
        api().get('/api/users'),
        api().post('/api/users').send({}),
        api().patch(`/api/users/${a.users[Role.ADMIN].id}`).send({}),
        api().get('/api/organization'),
        api().patch('/api/organization').send({}),
      ]) {
        const res = await call.set('Authorization', token);
        expect(res.status).toBe(403);
        expect(bodyOf(res).error.code).toBe('FORBIDDEN');
      }
    }
  });

  it('lists only members of the caller organization', async () => {
    const res = await api()
      .get('/api/users?pageSize=100&sort=email:asc')
      .set('Authorization', adminA)
      .expect(200);
    const { data, meta } = bodyOf<UserRow[]>(res);
    expect(meta).toEqual({ page: 1, pageSize: 100, total: 3 });
    expect(data.every((u) => u.email.endsWith('@alpha.test.invalid'))).toBe(
      true,
    );
    expect(data[0]).not.toHaveProperty('passwordHash');

    const searched = await api()
      .get('/api/users?q=bravo')
      .set('Authorization', adminA)
      .expect(200);
    expect(bodyOf<UserRow[]>(searched).data).toEqual([]);
  });

  it('rejects an unknown sort field and an oversized page', async () => {
    for (const query of ['sort=passwordHash:asc', 'pageSize=101']) {
      await api()
        .get(`/api/users?${query}`)
        .set('Authorization', adminA)
        .expect(400);
    }
  });

  it('hides users of another organization behind 404', async () => {
    const target = b.users[Role.ACCOUNTANT].id;
    const res = await api()
      .patch(`/api/users/${target}`)
      .set('Authorization', adminA)
      .send({ name: 'Hijacked' });
    expect(res.status).toBe(404);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: target } });
    expect(row.name).not.toBe('Hijacked');
  });

  it('refuses an organizationId supplied by the client', async () => {
    const res = await api()
      .post('/api/users')
      .set('Authorization', adminA)
      .send({
        email: 'x@alpha.test.invalid',
        name: 'X',
        role: 'ADMIN',
        password: 'Long#Passw0rd',
        organizationId: b.id,
      });
    expect(res.status).toBe(400);
    expect(
      await prisma.user.count({ where: { email: 'x@alpha.test.invalid' } }),
    ).toBe(0);
  });

  it('creates, updates and deactivates a member with audit rows', async () => {
    const created = await api()
      .post('/api/users')
      .set('Authorization', adminA)
      .send({
        email: 'New.Person@Alpha.test.invalid',
        name: 'New Person',
        role: 'ACCOUNTANT',
        password: 'Long#Passw0rd',
      })
      .expect(201);
    const user = bodyOf<UserRow>(created).data;
    expect(user.email).toBe('new.person@alpha.test.invalid');
    const token = await loginAs(app, user, 'Long#Passw0rd');

    await api()
      .patch(`/api/users/${user.id}`)
      .set('Authorization', adminA)
      .send({ isActive: false })
      .expect(200);
    await api().get('/api/auth/me').set('Authorization', token).expect(401);

    const trail = await app
      .get(AuditService, { strict: false })
      .list(a.id, 'User', user.id);
    expect(trail.map((row) => row.action)).toEqual(
      expect.arrayContaining(['user.create', 'user.update']),
    );
    expect(JSON.stringify(trail)).not.toContain('argon2');
    expect(
      await app
        .get(AuditService, { strict: false })
        .list(b.id, 'User', user.id),
    ).toEqual([]);
  });

  it('rejects a duplicate email and self-demotion', async () => {
    const duplicate = await api()
      .post('/api/users')
      .set('Authorization', adminA)
      .send({
        email: b.users[Role.ADMIN].email,
        name: 'Dup',
        role: 'ADMIN',
        password: 'Long#Passw0rd',
      });
    expect(duplicate.status).toBe(409);
    for (const change of [{ role: 'APPROVER' }, { isActive: false }]) {
      await api()
        .patch(`/api/users/${a.users[Role.ADMIN].id}`)
        .set('Authorization', adminA)
        .send(change)
        .expect(409);
    }
  });

  it('lets any member change their own name and password', async () => {
    const user = a.users[Role.APPROVER];
    const token = await loginAs(app, user);
    const patch = (body: object) =>
      api().patch('/api/users/me').set('Authorization', token).send(body);

    await patch({}).expect(400);
    await patch({ newPassword: 'Another#Passw0rd' }).expect(400);
    await patch({
      currentPassword: 'wrong',
      newPassword: 'Another#Passw0rd',
    }).expect(400);
    await patch({ role: 'ADMIN' }).expect(400);
    await patch({
      name: 'Renamed',
      currentPassword: 'Test#Passw0rd',
      newPassword: 'Another#Passw0rd',
    }).expect(200);
    await loginAs(app, user, 'Another#Passw0rd');
  });

  it('updates settings of the caller organization only, with audit', async () => {
    const res = await api()
      .patch('/api/organization')
      .set('Authorization', adminA)
      .send({ baseCurrency: 'inr', roundingTolerance: '0.5' })
      .expect(200);
    expect(bodyOf(res).data).toMatchObject({
      id: a.id,
      baseCurrency: 'INR',
      roundingTolerance: '0.5000',
    });
    const other = await api()
      .get('/api/organization')
      .set('Authorization', adminB)
      .expect(200);
    expect(bodyOf(other).data).toMatchObject({ id: b.id, baseCurrency: 'USD' });
    expect(
      await prisma.auditLog.count({
        where: { organizationId: a.id, action: 'org.update' },
      }),
    ).toBe(1);
  });

  it('validates organization settings', async () => {
    for (const body of [
      { baseCurrency: 'ZZZ' },
      { moneyScale: 3 },
      { roundingTolerance: 0.5 },
      { confidenceHigh: 50 },
      { locale: null },
      { isDemo: true },
    ]) {
      await api()
        .patch('/api/organization')
        .set('Authorization', adminA)
        .send(body)
        .expect(400);
    }
  });

  describe('withOrg', () => {
    let vendorB: string;

    beforeAll(async () => {
      vendorB = (
        await prisma.vendor.create({
          data: { organizationId: b.id, name: 'B Co', normalizedName: 'b co' },
        })
      ).id;
    });

    it('cannot read, change or delete another organization rows', async () => {
      const scoped = withOrg(prisma, a.id).vendor;
      const where = { id: vendorB };
      expect(await scoped.findUnique({ where })).toBeNull();
      expect(await scoped.findFirst({ where })).toBeNull();
      expect(await scoped.findMany()).toEqual([]);
      expect(await scoped.count()).toBe(0);
      // A caller-supplied organizationId cannot widen the scope.
      expect(
        await scoped.findMany({ where: { organizationId: b.id } }),
      ).toEqual([]);
      await expect(
        scoped.update({ where, data: { name: 'Stolen' } }),
      ).rejects.toThrow();
      await expect(scoped.delete({ where })).rejects.toThrow();
      expect((await scoped.updateMany({ data: { name: 'S' } })).count).toBe(0);
      expect((await scoped.deleteMany()).count).toBe(0);
      expect(await prisma.vendor.count({ where })).toBe(1);
    });

    it('stamps its own organization on created rows', async () => {
      const row = await withOrg(prisma, a.id).vendor.create({
        data: { organizationId: b.id, name: 'A Co', normalizedName: 'a co' },
      });
      expect(row.organizationId).toBe(a.id);
      const moved = await withOrg(prisma, a.id).vendor.update({
        where: { id: row.id },
        data: { organizationId: b.id },
      });
      expect(moved.organizationId).toBe(a.id);
    });
  });
});
