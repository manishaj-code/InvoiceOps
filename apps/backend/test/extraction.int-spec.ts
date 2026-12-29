// Persistence, projection and the extraction API against the test database,
// using a result produced by the demo adapter.
import { INestApplication } from '@nestjs/common';
import { ProcessingJob } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ExtractionPersistenceService } from '../src/extraction/persistence/extraction-persistence.service';
import fixture from './fixtures/demo-gst.json';
import { createTestApp } from './helpers/app';
import { MemoryStorage } from './helpers/memory-storage';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

interface ExtractionBody {
  data: {
    providerMode: string;
    jobId: string;
    normalize: { state: string; modelId: string };
    fields: { fieldKey: string; currentValue: string | null }[];
    lineItems: { lineTotal: string; quantity: string }[];
    taxes: { kind: string; amount: string; rate: string }[];
    summary: { totalFields: number; fieldsWithoutLocation: number };
    raw?: unknown;
  };
}

describe('extraction persistence and API', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let job: ProcessingJob;
  let vendorId: string;

  const persist = () => app.get(ExtractionPersistenceService).persist(job);
  const invoice = () =>
    prisma.invoice.findUniqueOrThrow({
      where: { id: job.invoiceId },
      include: { fields: true, lineItems: true, taxes: true },
    });
  const get = async (token: string, query = '', id: string = job.invoiceId) =>
    request(app.getHttpServer())
      .get(`/api/invoices/${id}/extraction${query}`)
      .set('Authorization', token);

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    await prisma.organization.update({
      where: { id: a.id },
      data: { locale: 'en-IN' },
    });
    const vendor = {
      name: 'Saffron Tech Solutions Pvt Ltd',
      normalizedName: 'saffron tech solutions',
      gstin: '29AAAAA0000A1ZY',
    };
    // Same vendor in both organizations: only the own one may be linked.
    await prisma.vendor.create({ data: { ...vendor, organizationId: b.id } });
    ({ id: vendorId } = await prisma.vendor.create({
      data: { ...vendor, organizationId: a.id },
    }));
    const { id: invoiceId } = await prisma.invoice.create({
      data: { organizationId: a.id, processingStatus: 'PROCESSING' },
    });
    job = await prisma.processingJob.create({
      data: { organizationId: a.id, invoiceId, stage: 'PERSIST' },
    });
    await prisma.invoiceExtraction.create({
      data: {
        organizationId: a.id,
        invoiceId,
        attempt: 1,
        providerMode: 'DEMO',
        operation: 'DEMO_FIXTURE',
        rawResponse: fixture.result,
        normalizeState: 'SUCCEEDED',
        bedrockModelId: fixture.normalization.meta.modelId,
        normalizedJson: fixture.normalization,
        pagesComplete: true,
      },
    });
    app = await createTestApp({ storage: new MemoryStorage() });
    await persist();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('projects the fields onto the invoice and links the vendor', async () => {
    const saved = await invoice();
    expect(saved).toMatchObject({
      vendorId,
      invoiceNumber: 'STS/26-27/152',
      invoiceNumberNorm: 'STS2627152',
      currency: 'INR',
      discount: null,
      shipping: null,
      version: 2,
    });
    expect(saved.totalAmount?.toFixed(2)).toBe('59472.00');
    expect(saved.invoiceDate?.toISOString().slice(0, 10)).toBe('2026-12-10');
    expect(saved.lineItems).toHaveLength(1);
    expect(saved.taxes.map((t) => t.kind).sort()).toEqual(['CGST', 'SGST']);
    expect(saved.fields.every((f) => f.extractionId)).toBe(true);
    const audit = await prisma.auditLog.findMany({
      where: { entityId: job.invoiceId, action: 'invoice.extraction_saved' },
    });
    expect(audit).toHaveLength(1);
  });

  it('can run again without duplicating or overriding a correction', async () => {
    const before = await invoice();
    await prisma.invoiceField.updateMany({
      where: { invoiceId: job.invoiceId, fieldKey: 'amount.total' },
      data: {
        currentValue: '60000.00',
        source: 'MANUAL',
        correctedAt: new Date(),
        correctedById: a.users.ACCOUNTANT.id,
      },
    });
    await persist();

    const after = await invoice();
    expect(after.fields).toHaveLength(before.fields.length);
    expect(after.lineItems).toHaveLength(1);
    expect(after.taxes).toHaveLength(2);
    expect(after.totalAmount?.toFixed(2)).toBe('60000.00');
    expect(
      after.fields.find((f) => f.fieldKey === 'amount.total'),
    ).toMatchObject({ source: 'MANUAL', extractedValue: '59472.00' });
  });

  it('returns the extraction with decimal strings and honest counts', async () => {
    const res = await get(await loginAs(app, a.users.APPROVER));
    expect(res.status).toBe(200);
    const { data } = res.body as ExtractionBody;
    expect(data).toMatchObject({
      providerMode: 'DEMO',
      jobId: job.id,
      normalize: { state: 'SUCCEEDED', modelId: 'demo-rules' },
      lineItems: [{ lineTotal: '50400.00', quantity: '12' }],
    });
    expect(data.taxes[0]).toMatchObject({
      kind: 'CGST',
      amount: '4536.00',
      rate: '9',
    });
    expect(data.summary.totalFields).toBe(data.fields.length);
    expect(data.raw).toBeUndefined();
  });

  it('gives the provider response to administrators only', async () => {
    const accountant = await loginAs(app, a.users.ACCOUNTANT);
    expect((await get(accountant, '?raw=1')).status).toBe(403);
    const res = await get(await loginAs(app, a.users.ADMIN), '?raw=1');
    expect((res.body as ExtractionBody).data.raw).toMatchObject({
      providerMode: 'DEMO',
    });
  });

  it('hides another organization and requires a session', async () => {
    const outsider = await loginAs(app, b.users.ADMIN);
    expect((await get(outsider, '?raw=1')).status).toBe(404);
    expect((await get('')).status).toBe(401);
  });
});
