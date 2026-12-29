// "Mark as reviewed": a person confirms flagged readings; only that review warning clears.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

interface Body<T> {
  data: T;
  error?: { code: string };
}
interface Reviewed {
  invoiceId: string;
  reviewedFieldKeys: string[];
  checksRefreshed: boolean;
}
interface Validation {
  latest: { results: { code: string; status: string; fieldKey?: string }[] };
}
interface Extraction {
  fields: {
    fieldKey: string;
    reviewRequired: boolean;
    reviewedAt: string | null;
    reviewedBy: string | null;
    currentValue: string | null;
  }[];
}

describe('marking extracted fields as reviewed', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let invoiceId: string;

  const server = () => app.getHttpServer();
  const get = (path: string) =>
    request(server()).get(`/api${path}`).set('Authorization', accountant);
  const review = (body: object, token = accountant) =>
    request(server())
      .post(`/api/invoices/${invoiceId}/fields/review`)
      .set('Authorization', token)
      .send(body);
  const data = <T>(body: unknown) => (body as Body<T>).data;
  const codeOf = (body: unknown) => (body as Body<unknown>).error?.code;
  const invoice = () =>
    prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const failedCodes = async () => {
    await request(server())
      .post(`/api/invoices/${invoiceId}/validate`)
      .set('Authorization', accountant)
      .expect(200);
    const { latest } = data<Validation>(
      (await get(`/invoices/${invoiceId}/validation`)).body,
    );
    return latest.results
      .filter((r) => r.status === 'FAILED')
      .map((r) => `${r.code}:${r.fieldKey ?? ''}`);
  };

  // Three flagged readings (low score, reading flag, missing score) and no currency.
  const seedInvoice = async () => {
    const { id } = await prisma.invoice.create({
      data: {
        organizationId: a.id,
        processingStatus: 'SUCCEEDED',
        reviewStatus: 'NEEDS_REVIEW',
        invoiceNumber: 'INV-1',
        invoiceDate: new Date('2026-12-15'),
        totalAmount: '100.00',
        subtotal: '100.00',
      },
    });
    const rows: [string, string, string | null, boolean][] = [
      ['vendor.name', 'Acme', '40.00', false],
      ['invoice.number', 'INV-1', '99.00', true],
      ['invoice.date', '2026-12-15', null, false],
      ['amount.total', '100.00', '99.00', false],
    ];
    await prisma.invoiceField.createMany({
      data: rows.map(([fieldKey, value, confidence, reviewRequired]) => ({
        organizationId: a.id,
        invoiceId: id,
        fieldKey,
        group: 'Invoice',
        rawText: value,
        extractedValue: value,
        currentValue: value,
        source: 'LOCAL_OCR' as const,
        confidence,
        reviewRequired,
      })),
    });
    return id;
  };

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    approver = await loginAs(app, a.users.APPROVER);
    outsider = await loginAs(app, b.users.ADMIN);
    invoiceId = await seedInvoice();
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('starts with the review warnings and a missing currency', async () => {
    const failed = await failedCodes();

    expect(failed).toEqual(
      expect.arrayContaining([
        'R001:vendor.name',
        'R001:invoice.number',
        'R001:invoice.date',
        'M004:invoice.currency',
      ]),
    );
    expect(failed).not.toContain('R001:amount.total');
  });

  it('rejects bad input, the approver and another organization', async () => {
    const { version } = await invoice();

    await review({}).expect(400);
    await review({ version, fieldKeys: ['not.a.field'] }).expect(400);
    await review({ version }, approver).expect(403);
    await review({ version }, outsider).expect(404);
    expect((await invoice()).version).toBe(version);
  });

  it('reviews only the fields named, and only they stop being flagged', async () => {
    const { version } = await invoice();

    const res = await review({
      version,
      fieldKeys: ['vendor.name'],
    }).expect(200);

    expect(data<Reviewed>(res.body)).toEqual({
      invoiceId,
      reviewedFieldKeys: ['vendor.name'],
      checksRefreshed: true,
    });
    const failed = await failedCodes();
    expect(failed).not.toContain('R001:vendor.name');
    expect(failed).toContain('R001:invoice.number');
  });

  it('reviews everything still flagged, and leaves unrelated failures alone', async () => {
    const { version } = await invoice();

    const res = await review({ version }).expect(200);

    expect(data<Reviewed>(res.body).reviewedFieldKeys.sort()).toEqual([
      'invoice.date',
      'invoice.number',
    ]);
    const failed = await failedCodes();
    expect(failed.filter((code) => code.startsWith('R001'))).toEqual([]);
    expect(failed).toContain('M004:invoice.currency');
  });

  it('records who and when, keeps the value, and shows it in the extraction', async () => {
    const stored = await prisma.invoiceField.findMany({ where: { invoiceId } });
    const reviewed = stored.filter((f) => f.reviewedAt !== null);

    expect(reviewed.map((f) => f.fieldKey).sort()).toEqual([
      'invoice.date',
      'invoice.number',
      'vendor.name',
    ]);
    for (const f of reviewed) {
      expect(f.reviewedById).toBe(a.users.ACCOUNTANT.id);
      expect(f.reviewRequired).toBe(false);
      expect(f.currentValue).toBe(f.extractedValue); // the reading was confirmed, not changed
      expect(f.source).toBe('LOCAL_OCR');
    }
    const view = data<Extraction>(
      (await get(`/invoices/${invoiceId}/extraction`)).body,
    );
    const date = view.fields.find((f) => f.fieldKey === 'invoice.date')!;
    expect(date.reviewedAt).toEqual(expect.any(String));
    const person = await prisma.user.findUniqueOrThrow({
      where: { id: a.users.ACCOUNTANT.id },
    });
    expect(date.reviewedBy).toBe(person.name);
    const total = view.fields.find((f) => f.fieldKey === 'amount.total')!;
    expect(total.reviewedAt).toBeNull();
  });

  it('writes one audit row per review with the fields and the person', async () => {
    const rows = await prisma.auditLog.findMany({
      where: { entityId: invoiceId, action: 'invoice.fields_reviewed' },
      orderBy: { createdAt: 'asc' },
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      actorId: a.users.ACCOUNTANT.id,
      after: { fieldKeys: ['vendor.name'] },
    });
    expect(rows[1].actorId).toBe(a.users.ACCOUNTANT.id);
  });

  it('does nothing, and says so, when no field is flagged any more', async () => {
    const before = await invoice();

    const res = await review({ version: before.version }).expect(200);

    expect(data<Reviewed>(res.body).reviewedFieldKeys).toEqual([]);
    expect((await invoice()).version).toBe(before.version);
    expect(
      await prisma.auditLog.count({
        where: { entityId: invoiceId, action: 'invoice.fields_reviewed' },
      }),
    ).toBe(2);
  });

  it('refuses a review made against an old version', async () => {
    const res = await review({ version: 1 }).expect(409);

    expect(codeOf(res.body)).toBe('CONFLICT');
  });

  it('refuses to review an approved invoice', async () => {
    const locked = await seedInvoice();
    await prisma.invoice.update({
      where: { id: locked },
      data: { approvalStatus: 'APPROVED' },
    });

    const res = await request(server())
      .post(`/api/invoices/${locked}/fields/review`)
      .set('Authorization', accountant)
      .send({ version: 1 })
      .expect(422);

    expect(codeOf(res.body)).toBe('INVOICE_LOCKED');
  });
});
