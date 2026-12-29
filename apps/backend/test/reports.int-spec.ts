// The ten reports over the demo seed: figures, exports, roles and isolation.
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import ExcelJS from 'exceljs';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DEMO_USERS } from '../../../database/seed/dataset';
import { DEFAULT_DEMO_PASSWORD, seedDemo } from '../../../database/seed/seed';
import { DEMO_ORG_ID } from '../../../database/seed/support';
import { Money } from '../src/common/money/money';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs } from './helpers/two-orgs';

const TYPES = [
  'invoices',
  'all-details',
  'vendors',
  'outstanding',
  'paid',
  'unpaid',
  'duplicates',
  'tax',
  'payments',
  'reconciliation',
  'unmatched',
];

interface Report {
  data: {
    columns: { key: string }[];
    rows: Record<string, string | number | null>[];
    totals: { currency: string; values: Record<string, string> }[];
  };
  meta: { total: number };
}
interface CurrencyAmount {
  currency: string;
  amount: string;
}

describe('reports', () => {
  let prisma: PrismaClient;
  let app: INestApplication<App>;
  let admin: string;
  let approver: string;
  let outsider: string;

  const get = (path: string, token = admin) =>
    request(app.getHttpServer()).get(`/api${path}`).set('Authorization', token);
  const report = async (path: string, token = admin) =>
    (await get(`/reports/${path}`, token).expect(200)).body as Report;

  /** Non-zero totals of one money column, by currency. */
  const totals = (body: Report, column: string) =>
    Object.fromEntries(
      body.data.totals
        .filter((t) => t.values[column] !== '0.00')
        .map((t) => [t.currency, t.values[column]]),
    );
  /** The same, added up straight from database rows. */
  const summed = (
    rows: { currency: string | null; amount: { toFixed(): string } | null }[],
  ) => {
    const sums = new Map<string, Money>();
    for (const { currency, amount } of rows) {
      if (!currency || !amount) continue;
      sums.set(
        currency,
        (sums.get(currency) ?? Money.zero()).add(Money.fromDecimal(amount)),
      );
    }
    return Object.fromEntries(
      [...sums]
        .map(([currency, sum]): [string, string] => [currency, sum.toString()])
        .filter(([, sum]) => sum !== '0.00'),
    );
  };

  beforeAll(async () => {
    prisma = createTestPrisma();
    await truncateAll(prisma);
    await seedDemo(prisma);
    const { b } = await createTwoOrgs(prisma);
    app = await createTestApp();
    const demo = (role: string) =>
      loginAs(
        app,
        {
          id: '',
          email: DEMO_USERS.find((user) => user.role === role)!.email,
        },
        DEFAULT_DEMO_PASSWORD,
      );
    admin = await demo('ADMIN');
    approver = await demo('APPROVER');
    outsider = await loginAs(app, b.users.ADMIN);
  }, 420_000);

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('totals invoices and vendors as the rows add up', async () => {
    const rows = await prisma.invoice.findMany({
      where: { organizationId: DEMO_ORG_ID, deletedAt: null },
    });
    const invoices = await report('invoices?pageSize=100');
    expect(invoices.meta.total).toBe(rows.length);
    expect(totals(invoices, 'total')).toEqual(
      summed(
        rows.map((r) => ({ currency: r.currency, amount: r.totalAmount })),
      ),
    );

    const vendors = await report('vendors?pageSize=100');
    expect(totals(vendors, 'invoiced')).toEqual(
      summed(
        rows
          .filter((r) => r.approvalStatus !== 'REJECTED')
          .map((r) => ({ currency: r.currency, amount: r.totalAmount })),
      ),
    );
  });

  it('agrees with the dashboard on what is paid and outstanding', async () => {
    const summary = (await get('/dashboard/summary').expect(200)).body as {
      data: {
        payments: {
          paid: { amounts: CurrencyAmount[] };
          unpaid: { amounts: CurrencyAmount[] };
        };
      };
    };
    const byCurrency = (list: CurrencyAmount[]) =>
      Object.fromEntries(
        list
          .filter((item) => item.amount !== '0.00')
          .map((item) => [item.currency, item.amount]),
      );
    const { paid, unpaid } = summary.data.payments;

    const outstanding = await report('outstanding?pageSize=100');
    expect(totals(outstanding, 'outstanding')).toEqual(
      byCurrency(unpaid.amounts),
    );
    const vendors = await report('vendors?pageSize=100');
    expect(totals(vendors, 'paid')).toEqual(byCurrency(paid.amounts));
    expect(totals(vendors, 'outstanding')).toEqual(byCurrency(unpaid.amounts));

    // The seed has five paid and three partly paid invoices.
    expect((await report('paid')).meta.total).toBe(5);
    const partial = await report(
      'outstanding?paymentStatus=PARTIALLY_PAID&pageSize=100',
    );
    expect(partial.meta.total).toBe(3);
    expect((await report('unpaid')).meta.total).toBe(
      outstanding.meta.total - 3,
    );
  });

  it('totals tax, payments and duplicates from their rows', async () => {
    const organizationId = DEMO_ORG_ID;
    const taxes = await prisma.invoiceTax.findMany({
      where: {
        organizationId,
        invoice: {
          approvalStatus: { not: 'REJECTED' },
          duplicatesAsSubject: { none: { decision: 'CONFIRMED_DUPLICATE' } },
        },
      },
      include: { invoice: true },
    });
    expect(totals(await report('tax?pageSize=100'), 'taxAmount')).toEqual(
      summed(
        taxes.map((t) => ({
          currency: t.invoice.currency,
          amount: t.amount,
        })),
      ),
    );

    const payments = await prisma.payment.findMany({
      where: { organizationId, status: 'RECORDED' },
    });
    const paymentReport = await report('payments?pageSize=100');
    expect(paymentReport.meta.total).toBe(payments.length);
    expect(totals(paymentReport, 'amount')).toEqual(summed(payments));

    expect((await report('duplicates')).meta.total).toBe(
      await prisma.duplicateDetection.count({ where: { organizationId } }),
    );
  });

  it('counts bank transactions and lists the unmatched ones', async () => {
    const rows = await prisma.bankTransaction.findMany({
      where: { organizationId: DEMO_ORG_ID },
    });
    const outgoing = rows.filter((r) => r.signedAmount.isNegative());
    const summary = await report('reconciliation');
    const sum = (key: string) =>
      summary.data.rows.reduce((total, row) => total + Number(row[key]), 0);
    expect(sum('transactions')).toBe(rows.length);
    expect(sum('outgoing')).toBe(outgoing.length);

    const unmatched = await report('unmatched?pageSize=100');
    expect(unmatched.meta.total).toBe(
      outgoing.filter((r) => r.reconState !== 'MATCHED').length,
    );
  });

  it('pages rows but totals all of them', async () => {
    const all = await report('invoices?pageSize=100');
    const page = await report('invoices?pageSize=5&page=2');
    expect(page.data.rows).toEqual(all.data.rows.slice(5, 10));
    expect(page.data.totals).toEqual(all.data.totals);
  });

  it('limits the approver to invoice reports without payment amounts', async () => {
    const catalog = (await get('/reports', approver).expect(200)).body as {
      data: { type: string }[];
    };
    expect(catalog.data.map((item) => item.type)).toEqual([
      'invoices',
      'all-details',
      'duplicates',
      'tax',
    ]);
    for (const type of TYPES) {
      const allowed = ['invoices', 'all-details', 'duplicates', 'tax'].includes(
        type,
      );
      await get(`/reports/${type}`, approver).expect(allowed ? 200 : 403);
    }
    for (const type of ['invoices', 'all-details']) {
      const { data } = await report(type, approver);
      expect(data.columns.map((c) => c.key)).not.toContain('allocated');
      expect(data.rows[0]).not.toHaveProperty('allocated');
    }
  });

  it('refuses unknown reports and filters', async () => {
    await get('/reports/ledger').expect(404);
    await get('/reports/vendors?status=APPROVED').expect(400);
    await get('/reports/invoices?status=NOPE').expect(400);
    await get('/reports/invoices?from=2026-13-01').expect(400);
    await get('/reports/invoices?from=2026-05-01&to=2026-04-01').expect(400);
    await get('/reports/invoices?format=pdf').expect(400);
  });

  it('shows another organization nothing, in every report and format', async () => {
    for (const type of TYPES) {
      expect((await report(type, outsider)).data.rows).toEqual([]);
      const csv = await get(`/reports/${type}?format=csv`, outsider).expect(
        200,
      );
      expect(csv.text.trim().split('\r\n')).toHaveLength(1);
    }
    const vendor = await prisma.vendor.findFirstOrThrow({
      where: { organizationId: DEMO_ORG_ID },
    });
    const filtered = await report(`invoices?vendorId=${vendor.id}`, outsider);
    expect(filtered.data.rows).toEqual([]);
    await get('/reports/invoices', '').expect(401);
  });

  it('exports neutralised CSV and XLSX and audits each export', async () => {
    const vendor = await prisma.vendor.findFirstOrThrow({
      where: { organizationId: DEMO_ORG_ID, invoices: { some: {} } },
    });
    await prisma.vendor.update({
      where: { id: vendor.id },
      data: { name: '=cmd|calc, "x"' },
    });
    const path = `/reports/invoices?vendorId=${vendor.id}`;

    const csv = await get(`${path}&format=csv`).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toMatch(
      /attachment; filename="invoices-report-.*\.csv"/,
    );
    expect(csv.text).toContain(`"'=cmd|calc, ""x"""`);

    const xlsx = await get(`${path}&format=xlsx`)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((xlsx.body as Buffer).buffer as ArrayBuffer);
    const sheet = workbook.getWorksheet('Invoice summary')!;
    expect(sheet.getCell('B2').value).toBe(`'=cmd|calc, "x"`);
    expect(workbook.getWorksheet('Totals')).toBeDefined();

    const exports = await prisma.auditLog.findMany({
      where: { organizationId: DEMO_ORG_ID, action: 'report.export' },
    });
    expect(exports).toHaveLength(2);
    expect(exports[0]).toMatchObject({
      entityType: 'Report',
      entityId: 'invoices',
    });
  });
});
