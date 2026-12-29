import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DEMO_USERS } from '../../../database/seed/dataset';
import { DEFAULT_DEMO_PASSWORD, seedDemo } from '../../../database/seed/seed';
import { DEMO_ORG_ID, seedId } from '../../../database/seed/support';
import { Money } from '../src/common/money/money';
import type {
  DashboardSummary,
  DashboardTrends,
} from '../src/dashboard/dashboard.types';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

describe('dashboard', () => {
  let prisma: PrismaClient;
  let app: INestApplication<App>;
  let other: TestOrg;
  const tokens: Record<string, string> = {};

  beforeAll(async () => {
    prisma = createTestPrisma();
    await truncateAll(prisma);
    await seedDemo(prisma);
    other = (await createTwoOrgs(prisma)).a;
    app = await createTestApp();
    for (const { role, email } of DEMO_USERS) {
      tokens[role] = await loginAs(
        app,
        { id: '', email },
        DEFAULT_DEMO_PASSWORD,
      );
    }
    tokens.OTHER = await loginAs(app, other.users.ADMIN);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  const get = (path: string, token = tokens.ADMIN) =>
    request(app.getHttpServer())
      .get(`/api/dashboard/${path}`)
      .set('Authorization', token);

  const summary = async (query = '', token?: string) =>
    (
      (await get(`summary${query}`, token).expect(200)).body as {
        data: DashboardSummary;
      }
    ).data;
  const trends = async (query = '', token?: string) =>
    (
      (await get(`trends${query}`, token).expect(200)).body as {
        data: DashboardTrends;
      }
    ).data;

  it('reports KPI figures that match the database', async () => {
    const rows = await prisma.invoice.findMany({
      where: { organizationId: DEMO_ORG_ID },
    });
    const expected = (currency: string) =>
      rows
        .filter((row) => row.currency === currency && row.totalAmount)
        .reduce(
          (sum, row) => sum.add(Money.fromDecimal(row.totalAmount!)),
          Money.zero(),
        )
        .toString();

    const data = await summary();

    expect(data).toMatchObject({
      totalInvoices: rows.length,
      pendingReview: 4,
      approved: 11,
      duplicates: 2,
      reconciliationExceptions: 5,
      includesDemoData: true,
    });
    expect(data.totalAmounts).toEqual([
      { currency: 'INR', amount: expected('INR') },
      { currency: 'USD', amount: expected('USD') },
    ]);
    expect(data.payments?.paid.count).toBe(5);
    expect(data.payments?.unpaid.count).toBe(6);
  });

  it('computes outstanding as total less allocations per currency', async () => {
    const rows = await prisma.invoice.findMany({
      where: {
        organizationId: DEMO_ORG_ID,
        approvalStatus: 'APPROVED',
        currency: 'USD',
      },
    });
    const outstanding = rows.reduce(
      (sum, row) =>
        sum.add(
          Money.fromDecimal(row.totalAmount!).sub(
            Money.fromDecimal(row.allocatedAmount),
          ),
        ),
      Money.zero(),
    );

    const data = await trends();

    expect(
      data.payments?.find((row) => row.currency === 'USD')?.outstanding,
    ).toBe(outstanding.toString());
  });

  it('returns chart series consistent with the KPIs', async () => {
    const [kpis, data] = await Promise.all([summary(), trends()]);
    const sum = (rows: { count: number }[]) =>
      rows.reduce((total, row) => total + row.count, 0);

    expect(sum(data.statusDistribution)).toBe(kpis.totalInvoices);
    expect(sum(data.monthly) + data.undatedInvoices).toBe(kpis.totalInvoices);
    expect(data.undatedInvoices).toBe(2);
    expect(data.monthly.map((point) => point.month)).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(data.reconciliation).toEqual([{ state: 'UNMATCHED', count: 6 }]);
  });

  it('applies every filter', async () => {
    const vendorId = seedId('vendor:summit');
    const count = (where: object) =>
      prisma.invoice.count({
        where: { organizationId: DEMO_ORG_ID, ...where },
      });

    expect((await summary(`?vendorId=${vendorId}`)).totalInvoices).toBe(
      await count({ vendorId }),
    );
    expect(
      (await summary('?from=2026-12-01&to=2026-12-31')).totalInvoices,
    ).toBe(await count({ invoiceDate: { gte: new Date('2026-12-01') } }));
    expect((await summary('?paymentStatus=PARTIALLY_PAID')).approved).toBe(3);
    // A status filter narrows the KPI instead of being replaced by it.
    const rejected = await summary('?approvalStatus=REJECTED');
    expect(rejected).toMatchObject({
      totalInvoices: 1,
      approved: 0,
      pendingReview: 0,
    });
  });

  it.each([
    '?from=2026-13-01',
    '?from=2026-02-30',
    '?from=2026-12-02&to=2026-12-01',
    '?vendorId=nope',
    '?approvalStatus=MAYBE',
    `?organizationId=${DEMO_ORG_ID}`,
  ])('rejects %s', async (query) => {
    await get(`summary${query}`).expect(400);
  });

  it('hides payment and reconciliation figures from the approver', async () => {
    const [kpis, data] = await Promise.all([
      summary('', tokens.APPROVER),
      trends('', tokens.APPROVER),
    ]);

    expect(kpis.payments).toBeNull();
    expect(kpis.reconciliationExceptions).toBeNull();
    expect(data.payments).toBeNull();
    expect(data.reconciliation).toBeNull();
    expect(kpis.approved).toBe(11);
  });

  it('shows another organization nothing of this one', async () => {
    const kpis = await summary('', tokens.OTHER);
    const data = await trends('', tokens.OTHER);
    const filtered = await summary(
      `?vendorId=${seedId('vendor:summit')}`,
      tokens.OTHER,
    );

    expect(kpis).toMatchObject({
      totalInvoices: 0,
      totalAmounts: [],
      approved: 0,
      duplicates: 0,
      reconciliationExceptions: 0,
    });
    expect(data).toMatchObject({
      monthly: [],
      vendors: [],
      statusDistribution: [],
      payments: [],
      reconciliation: [],
    });
    expect(filtered.totalInvoices).toBe(0);
    const options = await get('filters', tokens.OTHER).expect(200);
    expect(options.body).toEqual({ data: { vendors: [] } });
  });

  it('lists vendors for the filter and requires a session', async () => {
    const res = await get('filters').expect(200);
    expect(
      (res.body as { data: { vendors: unknown[] } }).data.vendors,
    ).toHaveLength(6);

    await request(app.getHttpServer())
      .get('/api/dashboard/summary')
      .expect(401);
  });
});
