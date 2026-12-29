// Validation and duplicate detection through the real app and test database.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  assertSubmittable,
  loadGateSnapshot,
} from '../src/approvals/approval-gate';
import { normalizeInvoiceNumber } from '../src/common/normalize/identifiers';
import { InvoiceEvents } from '../src/extraction/invoice-events';
import { TenantPrisma } from '../src/prisma/tenant-prisma';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

interface Body<T> {
  data: T;
  error?: { code: string };
}
interface Validation {
  status: string;
  results: {
    code: string;
    status: string;
    expected?: string;
    actual?: string;
  }[];
}
interface Duplicate {
  id: string;
  kind: string;
  decision: string;
  isNewer: boolean;
  reasons: { signal: string }[];
  matched: { id: string };
}

describe('validation and duplicate detection', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let vendorId: string;
  let older: string;
  let newer: string;

  const server = () => app.getHttpServer();
  const get = (path: string, token = accountant) =>
    request(server()).get(`/api${path}`).set('Authorization', token);
  const post = (path: string, token = accountant) =>
    request(server()).post(`/api${path}`).set('Authorization', token);
  const data = <T>(body: unknown) => (body as Body<T>).data;
  const codeOf = (body: unknown) => (body as Body<unknown>).error?.code;

  async function createInvoice(total: string, createdAt: string) {
    const invoice = await prisma.invoice.create({
      data: {
        organizationId: a.id,
        vendorId,
        processingStatus: 'SUCCEEDED',
        reviewStatus: 'NEEDS_REVIEW',
        invoiceNumber: 'AC-100',
        invoiceNumberNorm: normalizeInvoiceNumber('AC-100'),
        invoiceDate: new Date('2026-11-01'),
        currency: 'USD',
        subtotal: '100.00',
        totalAmount: total,
        createdAt: new Date(createdAt),
      },
    });
    await prisma.invoiceField.createMany({
      data: [
        ['invoice.number', 'AC-100'],
        ['invoice.date', '2026-11-01'],
        ['vendor.name', 'Acme'],
        ['invoice.currency', 'USD'],
        ['amount.total', total],
      ].map(([fieldKey, currentValue]) => ({
        organizationId: a.id,
        invoiceId: invoice.id,
        fieldKey,
        currentValue,
        group: 'Invoice',
        source: 'MANUAL' as const,
      })),
    });
    return invoice.id;
  }

  const processed = (invoiceId: string) =>
    app.get(InvoiceEvents).emitProcessed({
      organizationId: a.id,
      invoiceId,
      jobId: 'job-test',
      attempt: 1,
    });
  const duplicatesOf = async (id: string) =>
    data<Duplicate[]>((await get(`/invoices/${id}/duplicates`)).body);
  const rows = () =>
    prisma.duplicateDetection.findMany({ where: { organizationId: a.id } });
  const gate = async (id: string) =>
    assertSubmittable(
      await loadGateSnapshot(app.get(TenantPrisma).forOrg(a.id), id),
    );

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    approver = await loginAs(app, a.users.APPROVER);
    outsider = await loginAs(app, b.users.ADMIN);
    ({ id: vendorId } = await prisma.vendor.create({
      data: { organizationId: a.id, name: 'Acme', normalizedName: 'acme' },
    }));
    older = await createInvoice('100.00', '2026-11-02T00:00:00Z');
    newer = await createInvoice('100.00', '2026-11-03T00:00:00Z');
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('validates and detects when an invoice has been processed', async () => {
    await processed(newer);

    const found = await duplicatesOf(newer);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      kind: 'EXACT_INVOICE',
      decision: 'PENDING',
      isNewer: true,
      matched: { id: older },
    });
    const validation = data<{ latest: Validation }>(
      (await get(`/invoices/${newer}/validation`)).body,
    );
    expect(validation.latest.status).toBe('VALID');
  });

  it('is idempotent from either side of the pair', async () => {
    await processed(newer);
    await processed(older);

    expect(await rows()).toHaveLength(1);
    expect((await duplicatesOf(older))[0]).toMatchObject({ isNewer: false });
    expect(
      await prisma.auditLog.count({
        where: { organizationId: a.id, action: 'duplicate.detected' },
      }),
    ).toBe(1);
  });

  it('blocks submission of the newer invoice until decided', async () => {
    await expect(gate(newer)).rejects.toMatchObject({
      code: 'DUPLICATE_BLOCKS_APPROVAL',
    });
    // The older invoice is not the one in question.
    await processed(older);
    await expect(gate(older)).resolves.toBeUndefined();
  });

  it('records a confirmed duplicate, which keeps blocking (TC-DUP-07)', async () => {
    const [{ id }] = await rows();
    await post(`/duplicates/${id}/decision`)
      .send({ decision: 'CONFIRMED_DUPLICATE' })
      .expect(200);

    await expect(gate(newer)).rejects.toMatchObject({
      code: 'DUPLICATE_BLOCKS_APPROVAL',
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: a.id, action: 'duplicate.decided' },
    });
    expect(audit).toMatchObject({
      actorId: a.users.ACCOUNTANT.id,
      entityId: newer,
      before: { decision: 'PENDING' },
    });
  });

  it('does not raise a dismissed pair again (TC-DUP-06)', async () => {
    const [{ id }] = await rows();
    await post(`/duplicates/${id}/decision`)
      .send({ decision: 'DISMISSED' })
      .expect(200);

    // Even as another kind of match. The amounts stay consistent, so only the
    // duplicate decision is under test.
    await prisma.invoice.update({
      where: { id: newer },
      data: { subtotal: '120.00', totalAmount: '120.00' },
    });
    await processed(newer);

    expect(await rows()).toMatchObject([
      { id, kind: 'EXACT_INVOICE', decision: 'DISMISSED' },
    ]);
    await expect(gate(newer)).resolves.toBeUndefined();
  });

  it('removes an undecided match that no longer holds', async () => {
    const third = await createInvoice('100.00', '2026-11-04T00:00:00Z');
    await processed(third);
    expect((await duplicatesOf(third)).length).toBeGreaterThan(0);

    await prisma.invoice.update({
      where: { id: third },
      data: { invoiceNumberNorm: 'OTHER', invoiceDate: new Date('2026-05-01') },
    });
    await processed(third);

    expect(await duplicatesOf(third)).toEqual([]);
  });

  it('keeps every run and reports expected against actual', async () => {
    await prisma.invoice.update({
      where: { id: newer },
      data: {
        subtotal: '100.00',
        totalAmount: '175.00',
        reviewStatus: 'REVIEWED',
      },
    });

    const res = await post(`/invoices/${newer}/validate`).expect(200);

    const run = data<Validation>(res.body);
    expect(run.status).toBe('INVALID');
    expect(run.results.find((r) => r.code === 'F005')).toMatchObject({
      status: 'FAILED',
      expected: '100.00',
      actual: '175.00',
    });
    const stored = data<{ latest: Validation; history: unknown[] }>(
      (await get(`/invoices/${newer}/validation`)).body,
    );
    expect(stored.latest.status).toBe('INVALID');
    expect(stored.history.length).toBeGreaterThan(1);
    // A failing invoice cannot stay in the approval queue.
    expect(
      await prisma.invoice.findUniqueOrThrow({ where: { id: newer } }),
    ).toMatchObject({ reviewStatus: 'NEEDS_REVIEW' });
    await expect(gate(newer)).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKS_APPROVAL',
    });
  });

  it('refuses to validate an invoice that was not processed', async () => {
    const { id } = await prisma.invoice.create({
      data: { organizationId: a.id, processingStatus: 'QUEUED' },
    });

    const res = await post(`/invoices/${id}/validate`).expect(409);

    expect(codeOf(res.body)).toBe('INVALID_STATE_TRANSITION');
  });

  it('limits writing to administrators and accountants', async () => {
    const [{ id }] = await rows();

    await get(`/invoices/${newer}/validation`, approver).expect(200);
    await post(`/invoices/${newer}/validate`, approver).expect(403);
    await post(`/duplicates/${id}/decision`, approver)
      .send({ decision: 'DISMISSED' })
      .expect(403);
    await post(`/duplicates/${id}/decision`)
      .send({ decision: 'PENDING' })
      .expect(400);
  });

  it('hides everything from another organization', async () => {
    const [{ id }] = await rows();

    await get(`/invoices/${newer}/validation`, outsider).expect(404);
    await get(`/invoices/${newer}/duplicates`, outsider).expect(404);
    await post(`/invoices/${newer}/validate`, outsider).expect(404);
    await post(`/duplicates/${id}/decision`, outsider)
      .send({ decision: 'DISMISSED' })
      .expect(404);
    expect(
      await prisma.invoiceValidation.count({ where: { organizationId: b.id } }),
    ).toBe(0);
  });
});
