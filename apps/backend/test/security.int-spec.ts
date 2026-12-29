// Route-wide security checks: TC-SEC-01, 03, 05 (docs/23) and master criterion
// 15. Every route × role, and every record-addressing route from another
// organization, against the real app and test database.
import './helpers/email-env';
import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { CAPABILITIES } from '../src/common/permissions';
import { createTestApp } from './helpers/app';
import { MemoryStorage } from './helpers/memory-storage';
import { makeInvoice, makeVendor } from './helpers/payables';
import { csv, reconciliationApi } from './helpers/reconciliation-api';
import { Route, ROUTES, Targets } from './helpers/route-table';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const ROLES = Object.values(Role);

const data = <T>(res: { body: unknown }) => (res.body as { data: T }).data;
const label = (route: Route) => `${route.method.toUpperCase()} ${route.path}`;
const allowed = (route: Route, role: Role) =>
  route.access === 'public' ||
  route.access === 'authenticated' ||
  CAPABILITIES[route.access].includes(role);

describe('security: routes, roles and organizations', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let targets: Targets;
  const tokens = {} as Record<Role, string>;
  let adminB: string;

  const call = (
    route: Route,
    path: string,
    token?: string,
    body: object = {},
  ) => {
    let req = request(app.getHttpServer())[route.method](`/api${path}`);
    if (token) req = req.set('Authorization', token);
    return route.method === 'get' ? req : req.send(body);
  };
  /** The route with ids that exist nowhere, so an allowed call changes nothing. */
  const blank = (route: Route) =>
    route.path
      .replace('{type}', 'invoices')
      .replace(/\{\w+\}/g, () => randomUUID());

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp({ storage: new MemoryStorage() });
    for (const role of ROLES) tokens[role] = await loginAs(app, a.users[role]);
    adminB = await loginAs(app, b.users.ADMIN);
    targets = await recordsOfOrgA();
  }, 420_000);

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  /** One of every record a caller can address, all owned by organization A. */
  async function recordsOfOrgA(): Promise<Targets> {
    const admin = tokens.ADMIN;
    const http = () => request(app.getHttpServer());
    const vendor = await makeVendor(prisma, a.id, 'Alpha Supplies');
    const otherVendor = await makeVendor(prisma, a.id, 'Alpha Services');

    const uploaded = await http()
      .post('/api/invoices/upload')
      .set('Authorization', admin)
      .attach('files[]', Buffer.from('%PDF-1.7\nalpha'), 'alpha.pdf')
      .expect(200);
    const [{ invoiceId: documentInvoice }] =
      data<{ invoiceId: string }[]>(uploaded);

    const approved = await makeInvoice(prisma, a.id, '500.00', {
      vendorId: vendor.id,
      invoiceNumber: 'ALPHA-1',
    });
    const created = await http()
      .post('/api/payments')
      .set('Authorization', admin)
      .send({
        vendorId: vendor.id,
        paymentDate: '2026-12-01',
        amount: '300.00',
        currency: 'USD',
        reference: 'ALPHA-1',
        allocations: [{ invoiceId: approved.id, amount: '100.00' }],
      })
      .expect(201);
    const payment = data<{ id: string }>(created);
    const allocation = await prisma.paymentAllocation.findFirstOrThrow({
      where: { paymentId: payment.id },
    });

    const api = reconciliationApi(
      () => app,
      () => admin,
    );
    const statement = await api.imported(
      csv('2026-12-01,Transfer,ALPHA-1,300.00,,USD'),
    );
    const [transaction] = (await api.run(statement.id)).transactions;

    const duplicate = await prisma.duplicateDetection.create({
      data: {
        organizationId: a.id,
        invoiceId: documentInvoice,
        matchedInvoiceId: approved.id,
        kind: 'POTENTIAL',
        score: '0.7000',
        reasons: [],
      },
    });

    return {
      // The uploaded one, so the document routes have something to protect.
      invoice: documentInvoice,
      vendor: vendor.id,
      otherVendor: otherVendor.id,
      payment: payment.id,
      allocation: allocation.id,
      statement: statement.id,
      transaction: transaction.id,
      match: transaction.matches[0].id,
      duplicate: duplicate.id,
      user: a.users.ACCOUNTANT.id,
    };
  }

  it('lists every route the API serves', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const served = Object.entries(document.paths).flatMap(([path, item]) =>
      Object.keys(item).map(
        (method) => `${method.toUpperCase()} ${path.replace(/^\/api/, '')}`,
      ),
    );
    expect(served.sort()).toEqual(ROUTES.map(label).sort());
  });

  it('TC-SEC-01 refuses every protected route without a token', async () => {
    const wrong: string[] = [];
    for (const route of ROUTES.filter((r) => r.access !== 'public')) {
      const res = await call(route, blank(route));
      if (res.status !== 401) wrong.push(`${label(route)} -> ${res.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it.each(ROLES)(
    'TC-SEC-05 gives %s exactly the routes its role allows',
    async (role) => {
      const wrong: string[] = [];
      for (const route of ROUTES) {
        if (route.access === 'public') continue;
        const { status } = await call(route, blank(route), tokens[role]);
        const denied = status === 403;
        const broken = status === 401 || status >= 500;
        if (broken || denied === allowed(route, role)) {
          wrong.push(`${label(route)} -> ${status}`);
        }
      }
      expect(wrong).toEqual([]);
    },
  );

  it("TC-SEC-03 hides organization A's records from organization B", async () => {
    const before = await prisma.auditLog.count({
      where: { organizationId: a.id },
    });
    const wrong: string[] = [];
    for (const route of ROUTES) {
      if (!route.foreign) continue;
      // Reports name no record; their isolation is checked by content below.
      if (route.path === '/reports/{type}') continue;
      const { path, body } = route.foreign(targets);
      const res = await call(route, path, adminB, body);
      if (res.status !== 404) wrong.push(`${label(route)} -> ${res.status}`);
    }
    expect(wrong).toEqual([]);
    expect(
      await prisma.auditLog.count({ where: { organizationId: a.id } }),
    ).toBe(before);
  });

  it("keeps A's records out of B's lists and reports", async () => {
    const get = (path: string) =>
      request(app.getHttpServer())
        .get(`/api${path}`)
        .set('Authorization', adminB)
        .expect(200);
    const lists = [
      '/invoices',
      '/vendors',
      '/payments',
      '/reconciliation',
      '/approvals',
    ];
    for (const path of lists) {
      expect({ path, rows: data<unknown[]>(await get(path)) }).toEqual({
        path,
        rows: [],
      });
    }
    const catalog = data<{ type: string }[]>(await get('/reports'));
    expect(catalog).toHaveLength(11);
    for (const { type } of catalog) {
      const { rows } = data<{ rows: unknown[] }>(await get(`/reports/${type}`));
      expect({ type, rows }).toEqual({ type, rows: [] });
    }
  });

  it('accepts no token signed for another organization id', async () => {
    const [header, payload, signature] = tokens.ADMIN.slice(7).split('.');
    const claims = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as Record<string, unknown>;
    const forged = Buffer.from(
      JSON.stringify({ ...claims, orgId: b.id }),
    ).toString('base64url');
    await request(app.getHttpServer())
      .get('/api/invoices')
      .set('Authorization', `Bearer ${header}.${forged}.${signature}`)
      .expect(401);
  });

  it('limits uploads to twenty a minute per signed-in user', async () => {
    const limited = await createTestApp({ rateLimit: true });
    try {
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 21; attempt += 1) {
        const res = await request(limited.getHttpServer())
          .post('/api/invoices/upload')
          .set('Authorization', tokens.ACCOUNTANT);
        statuses.push(res.status);
      }
      expect(statuses.slice(0, 20)).not.toContain(429);
      expect(statuses[20]).toBe(429);
    } finally {
      await limited.close();
    }
  });
});
