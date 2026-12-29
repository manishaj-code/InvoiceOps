// The Daily Work Agent (docs/36): the route, roles, isolation and items leaving the list.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Worklist } from '../src/worklist/worklist.types';
import { createTestApp } from './helpers/app';
import { makeInvoice, makeVendor } from './helpers/payables';
import { data } from './helpers/payment-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const DAY_MS = 24 * 60 * 60 * 1000;
const fromToday = (days: number) =>
  new Date(
    `${new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)}T00:00:00Z`,
  );

const MANDATORY = [
  'invoice.number',
  'invoice.date',
  'vendor.name',
  'invoice.currency',
  'amount.total',
];

describe('worklist', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  const tokens: Record<
    'admin' | 'accountant' | 'approver' | 'outsider',
    string
  > = { admin: '', accountant: '', approver: '', outsider: '' };
  let overdueId: string;

  const get = async (as: keyof typeof tokens) =>
    data<Worklist>(
      (
        await request(app.getHttpServer())
          .get('/api/worklist')
          .set('Authorization', tokens[as])
          .expect(200)
      ).body,
    );
  const titles = (list: Worklist) => list.items.map((item) => item.title);

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    tokens.admin = await loginAs(app, a.users.ADMIN);
    tokens.accountant = await loginAs(app, a.users.ACCOUNTANT);
    tokens.approver = await loginAs(app, a.users.APPROVER);
    tokens.outsider = await loginAs(app, b.users.ADMIN);
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('is empty when nothing is open', async () => {
    expect(await get('admin')).toMatchObject({
      items: [],
      total: 0,
      omitted: 0,
    });
  });

  it('lists each role only its own work, in order', async () => {
    const vendor = await makeVendor(prisma, a.id, 'Omega');
    const overdue = await makeInvoice(prisma, a.id, '84000.00', {
      vendorId: vendor.id,
      invoiceNumber: 'PAY-1',
      dueDate: fromToday(-6),
    });
    overdueId = overdue.id;
    await makeInvoice(prisma, a.id, '50.00', {
      vendorId: vendor.id,
      invoiceNumber: 'WAIT-1',
      dueDate: fromToday(2),
      approvalStatus: 'PENDING',
      submittedById: a.users.ACCOUNTANT.id,
      validations: {
        create: { organizationId: a.id, status: 'VALID', results: [] },
      },
      fields: {
        create: MANDATORY.map((fieldKey) => ({
          organizationId: a.id,
          fieldKey,
          group: fieldKey.split('.')[0],
          currentValue: 'x',
          source: 'MANUAL' as const,
        })),
      },
    });
    await makeInvoice(prisma, a.id, '10.00', {
      invoiceNumber: 'FAIL-1',
      processingStatus: 'FAILED',
      reviewStatus: 'NOT_REVIEWED',
      approvalStatus: 'PENDING',
    });
    await prisma.bankStatement.create({
      data: {
        organizationId: a.id,
        fileName: 'nov.csv',
        importedById: a.users.ACCOUNTANT.id,
        transactions: {
          create: [1, 2].map((rowNumber) => ({
            organizationId: a.id,
            rowNumber,
            rowFingerprint: `work-${rowNumber}`,
            txnDate: fromToday(-30),
            debit: '12.50',
            signedAmount: '-12.50',
            currency: 'USD',
            rawRow: {},
          })),
        },
      },
    });

    const accountant = await get('accountant');
    expect(titles(accountant)).toEqual([
      'PAY-1',
      'FAIL-1',
      '2 bank rows unmatched',
    ]);
    expect(accountant.items[0]).toMatchObject({
      level: 1,
      nextStep: 'Record payment',
      amount: '84000.00',
    });
    expect(accountant.items[2]).toMatchObject({
      amount: '25.00',
      currency: 'USD',
      subtitle: 'nov.csv',
    });

    const approver = await get('approver');
    expect(titles(approver)).toEqual(['WAIT-1']);
    expect(approver.items[0].nextStep).toBe('Approve or reject');
    expect(JSON.stringify(approver)).not.toMatch(/bank|payment/i);

    expect(titles(await get('admin'))).toEqual([
      'PAY-1',
      'WAIT-1',
      'FAIL-1',
      '2 bank rows unmatched',
    ]);
  });

  it('shows another organization nothing', async () => {
    expect((await get('outsider')).total).toBe(0);
  });

  it('drops an item once its action is done', async () => {
    const vendor = await prisma.invoice.findUniqueOrThrow({
      where: { id: overdueId },
      select: { vendorId: true },
    });
    await request(app.getHttpServer())
      .post('/api/payments')
      .set('Authorization', tokens.accountant)
      .send({
        vendorId: vendor.vendorId,
        paymentDate: fromToday(0).toISOString().slice(0, 10),
        amount: '84000.00',
        currency: 'USD',
        allocations: [{ invoiceId: overdueId, amount: '84000.00' }],
      })
      .expect(201);

    expect(titles(await get('accountant'))).not.toContain('PAY-1');
  });

  it('refuses a visitor who is not signed in', async () => {
    await request(app.getHttpServer()).get('/api/worklist').expect(401);
  });
});
