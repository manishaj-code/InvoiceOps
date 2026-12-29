// Corrections and submission through the real app and test database.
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
interface Extraction {
  fields: {
    fieldKey: string;
    currentValue: string | null;
    extractedValue: string | null;
    source: string;
    bbox: unknown;
    correctedBy: string | null;
    corrections: { previousValue: string; newValue: string; reason: string }[];
  }[];
  lineItems: {
    id: string;
    lineNo: number;
    description: string;
    source: string;
  }[];
}

const BOX = { left: 0.1, top: 0.2, width: 0.3, height: 0.05 };

describe('corrections and submission', () => {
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
  const patch = (body: object, token = accountant) =>
    request(server())
      .patch(`/api/invoices/${invoiceId}`)
      .set('Authorization', token)
      .send(body);
  const submit = (token = accountant) =>
    request(server())
      .post(`/api/invoices/${invoiceId}/submit`)
      .set('Authorization', token);
  const data = <T>(body: unknown) => (body as Body<T>).data;
  const codeOf = (body: unknown) => (body as Body<unknown>).error?.code;
  const invoice = () =>
    prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const extraction = async () =>
    data<Extraction>((await get(`/invoices/${invoiceId}/extraction`)).body);
  const field = async (key: string) =>
    (await extraction()).fields.find((f) => f.fieldKey === key)!;

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    approver = await loginAs(app, a.users.APPROVER);
    outsider = await loginAs(app, b.users.ADMIN);

    const organizationId = a.id;
    ({ id: invoiceId } = await prisma.invoice.create({
      data: {
        organizationId,
        processingStatus: 'SUCCEEDED',
        reviewStatus: 'NEEDS_REVIEW',
        currency: 'USD',
        subtotal: '100.00',
        totalAmount: '175.00',
      },
    }));
    await prisma.invoiceField.createMany({
      data: [
        ['invoice.date', '2026-11-01'],
        ['vendor.name', 'Acme'],
        ['invoice.currency', 'USD'],
        ['amount.subtotal', '100.00'],
        ['amount.total', '175.00'],
      ].map(([fieldKey, value]) => ({
        organizationId,
        invoiceId,
        fieldKey,
        group: 'Invoice',
        rawText: value,
        extractedValue: value,
        currentValue: value,
        source: 'TEXTRACT' as const,
        confidence: '99.00',
        bbox: BOX,
        page: 1,
      })),
    });
    await prisma.invoiceLineItem.createMany({
      data: ['First', 'Second'].map((description, index) => ({
        organizationId,
        invoiceId,
        lineNo: index + 1,
        description,
        lineTotal: '50.00',
      })),
    });
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('refuses submission while the invoice fails validation', async () => {
    const res = await submit().expect(422);

    expect(codeOf(res.body)).toBe('VALIDATION_BLOCKS_APPROVAL');
    expect((await invoice()).reviewStatus).toBe('NEEDS_REVIEW');
  });

  it('rejects bad input, the approver and another organization', async () => {
    const { version } = await invoice();
    const change = { fieldKey: 'amount.total', value: '100.00' };

    await patch({ version, fields: [{ ...change, value: '1,00' }] }).expect(
      400,
    );
    await patch({ version, fields: [{ ...change, fieldKey: 'x' }] }).expect(
      400,
    );
    await patch({ fields: [change] }).expect(400);
    await patch({ version, fields: [change] }, approver).expect(403);
    await patch({ version, fields: [change] }, outsider).expect(404);
    await submit(approver).expect(403);
    await submit(outsider).expect(404);
    expect((await field('amount.total')).currentValue).toBe('175.00');
  });

  it('keeps the original, records the change and validates again', async () => {
    const { version } = await invoice();

    const res = await patch({
      version,
      fields: [
        { fieldKey: 'amount.total', value: '100', reason: 'misread' },
        { fieldKey: 'invoice.number', value: 'AC-7' },
      ],
    }).expect(200);

    expect(data(res.body)).toMatchObject({
      changedFields: ['amount.total', 'invoice.number'],
      checksRefreshed: true,
    });
    expect(await field('amount.total')).toMatchObject({
      currentValue: '100.00',
      extractedValue: '175.00',
      source: 'MANUAL',
      bbox: BOX,
      correctedBy: expect.any(String) as string,
      corrections: [
        { previousValue: '175.00', newValue: '100.00', reason: 'misread' },
      ],
    });
    const stored = await invoice();
    expect(stored.totalAmount?.toFixed(2)).toBe('100.00');
    expect(stored.invoiceNumber).toBe('AC-7');
    const run = await prisma.invoiceValidation.findFirstOrThrow({
      where: { invoiceId },
      orderBy: { runAt: 'desc' },
    });
    expect(run.status).not.toBe('INVALID');
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: invoiceId, action: 'invoice.field_corrected' },
    });
    expect(audit).toMatchObject({
      actorId: a.users.ACCOUNTANT.id,
      before: { fields: { 'amount.total': '175.00', 'invoice.number': null } },
      after: { fields: { 'amount.total': '100.00', 'invoice.number': 'AC-7' } },
    });
  });

  it('refuses a change made against an old version', async () => {
    const res = await patch({
      version: 1,
      fields: [{ fieldKey: 'invoice.number', value: 'AC-8' }],
    }).expect(409);

    expect(codeOf(res.body)).toBe('CONFLICT');
  });

  it('submits once and records who did', async () => {
    await submit().expect(200);

    expect(await invoice()).toMatchObject({
      reviewStatus: 'REVIEWED',
      approvalStatus: 'PENDING',
      submittedById: a.users.ACCOUNTANT.id,
    });
    expect(
      await prisma.approval.findMany({ where: { invoiceId } }),
    ).toMatchObject([{ action: 'SUBMITTED' }]);
    expect(
      await prisma.auditLog.count({
        where: { entityId: invoiceId, action: 'invoice.submitted' },
      }),
    ).toBe(1);
    const again = await submit().expect(409);
    expect(codeOf(again.body)).toBe('INVALID_STATE_TRANSITION');
  });

  it('edits, adds and removes lines and returns to review', async () => {
    const [, second] = (await extraction()).lineItems;
    const { version } = await invoice();

    await patch({
      version,
      lineItems: [
        { id: second.id, description: 'Second', lineTotal: '50' },
        { description: 'Added', lineTotal: '50.00' },
      ],
    }).expect(200);

    expect((await extraction()).lineItems).toMatchObject([
      { id: second.id, lineNo: 1, source: 'TEXTRACT' },
      { lineNo: 2, description: 'Added', source: 'MANUAL' },
    ]);
    expect((await invoice()).reviewStatus).toBe('NEEDS_REVIEW');
  });

  it('returns a rejected invoice to the queue when resubmitted', async () => {
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { approvalStatus: 'REJECTED' },
    });

    await submit().expect(200);

    expect((await invoice()).approvalStatus).toBe('PENDING');
  });

  it('locks an approved invoice', async () => {
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { approvalStatus: 'APPROVED' },
    });
    const { version } = await invoice();

    const res = await patch({
      version,
      fields: [{ fieldKey: 'invoice.number', value: 'AC-9' }],
    }).expect(422);

    expect(codeOf(res.body)).toBe('INVOICE_LOCKED');
    await submit().expect(409);
  });
});
