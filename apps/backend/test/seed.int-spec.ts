import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DEMO_USERS, INVOICES } from '../../../database/seed/dataset';
import {
  countDemoRows,
  DEFAULT_DEMO_PASSWORD,
  seedDemo,
} from '../../../database/seed/seed';
import { invoiceId as seedInvoiceId } from '../../../database/seed/invoices';
import { DEMO_ORG_ID } from '../../../database/seed/support';
import { Money } from '../src/common/money/money';
import { computePaymentStatus } from '../src/payments/payment-status';
import type { RuleResult } from '../src/validation/rules/types';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';

describe('demo seed', () => {
  let prisma: PrismaClient;
  let app: INestApplication<App>;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await truncateAll(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
  }, 420_000);

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('creates the contracted dataset and is idempotent', async () => {
    const first = await countDemoRows(prisma);
    await seedDemo(prisma);

    expect(await countDemoRows(prisma)).toEqual(first);
    expect(first.members).toBe(3);
    expect(first.vendors).toBeGreaterThanOrEqual(5);
    expect(first.invoices).toBeGreaterThanOrEqual(15);
    expect(first.duplicates).toBe(2);
    // One run per extracted seed invoice; reseeding adds none.
    expect(first.validations).toBe(INVOICES.length);
  }, 420_000);

  it('keeps cached allocation and payment status consistent with the rows', async () => {
    const invoices = await prisma.invoice.findMany({
      where: { organizationId: DEMO_ORG_ID },
      include: { allocations: true },
    });

    for (const invoice of invoices) {
      const allocated = invoice.allocations.reduce(
        (sum, a) => sum.add(Money.fromDecimal(a.amount)),
        Money.zero(),
      );
      const total =
        invoice.totalAmount && Money.fromDecimal(invoice.totalAmount);
      expect(Money.fromDecimal(invoice.allocatedAmount).toString()).toBe(
        allocated.toString(),
      );
      expect(invoice.paymentStatus).toBe(
        computePaymentStatus(total, allocated).status,
      );
      expect(invoice.isDemo).toBe(true);
    }
    const withStatus = (status: string) =>
      invoices.filter((i) => i.paymentStatus === status).length;
    expect(withStatus('PAID')).toBe(5);
    expect(withStatus('PARTIALLY_PAID')).toBe(3);
  });

  it('claims no extraction or confidence for seeded values', async () => {
    const where = { organizationId: DEMO_ORG_ID };

    expect(await prisma.invoiceExtraction.count({ where })).toBe(0);
    expect(
      await prisma.invoiceField.count({
        where: {
          ...where,
          OR: [{ source: { not: 'MANUAL' } }, { confidence: { not: null } }],
        },
      }),
    ).toBe(0);
    expect(INVOICES.some((invoice) => invoice.totalError)).toBe(true);
  });

  it('validates with the real rules and finds the wrong total', async () => {
    const wrong = INVOICES.findIndex((invoice) => invoice.totalError);
    const run = await prisma.invoiceValidation.findFirstOrThrow({
      where: { invoiceId: seedInvoiceId(wrong) },
    });

    expect(run.status).toBe('INVALID');
    const results = run.results as unknown as RuleResult[];
    const total = results.find((r) => r.code === 'F005');
    expect(total?.status).toBe('FAILED');
    expect(total?.expected).not.toBe(total?.actual);
    expect(
      await prisma.invoiceValidation.count({
        where: { organizationId: DEMO_ORG_ID, status: 'INVALID' },
      }),
    ).toBe(1);
  });

  it.each(DEMO_USERS)('lets the $role sign in', async ({ email, role }) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: DEFAULT_DEMO_PASSWORD })
      .expect(200);

    expect((res.body as { data: { role: string } }).data.role).toBe(role);
  });

  it('reset removes added data and restores the dataset', async () => {
    const seeded = await countDemoRows(prisma);
    await prisma.vendor.create({
      data: {
        organizationId: DEMO_ORG_ID,
        name: 'Added during a demo',
        normalizedName: 'added during a demo',
      },
    });
    await prisma.emailMessage.create({
      data: {
        organizationId: DEMO_ORG_ID,
        messageKey: 'added-during-a-demo',
        uid: 1n,
        uidValidity: 1n,
        sender: 'billing@vendor.invalid',
        subject: 'Added during a demo',
        receivedAt: new Date(),
        status: 'HELD',
      },
    });

    await seedDemo(prisma, { reset: true });

    expect(await countDemoRows(prisma)).toEqual(seeded);
    expect(await prisma.emailMessage.count()).toBe(0);
  }, 420_000);
});
