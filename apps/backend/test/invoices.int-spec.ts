// Upload, list, detail, document access, queueing and tenant isolation.
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { invoiceDisplayStatus } from '../src/invoices/display-status';
import { DISPLAY_STATUSES } from '../src/invoices/display-status';
import { displayStatusWhere } from '../src/invoices/invoice-list.filters';
import { createTestApp } from './helpers/app';
import { MemoryStorage } from './helpers/memory-storage';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const storage = new MemoryStorage();

interface UploadItem {
  fileName: string;
  status: 'STORED' | 'REJECTED';
  invoiceId: string | null;
  warnings: { code: string; matchedInvoiceId: string }[];
  error?: { code: string };
}
interface Summary {
  id: string;
  displayStatus: string;
  fileName: string | null;
  duplicates: { pending: number };
}

const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;
const codeOf = (res: { body: unknown }) =>
  (res.body as { error: { code: string } }).error.code;

const PDF = Buffer.from('%PDF-1.7\nfirst invoice');
const OTHER_PDF = Buffer.from('%PDF-1.7\nsecond invoice');

describe('invoices', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountantA: string;
  let approverA: string;
  let adminB: string;
  let firstId: string;

  const http = () => request(app.getHttpServer());
  const get = (path: string, token: string) =>
    http().get(`/api${path}`).set('Authorization', token);
  const post = (path: string, token: string) =>
    http().post(`/api${path}`).set('Authorization', token);
  const upload = (token: string, files: [string, Buffer][]) => {
    const req = post('/invoices/upload', token);
    for (const [name, body] of files) req.attach('files[]', body, name);
    return req;
  };
  const actionsFor = async (invoiceId: string) =>
    (await prisma.auditLog.findMany({ where: { entityId: invoiceId } })).map(
      (entry) => entry.action,
    );

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp({ storage });
    accountantA = await loginAs(app, a.users[Role.ACCOUNTANT]);
    approverA = await loginAs(app, a.users[Role.APPROVER]);
    adminB = await loginAs(app, b.users[Role.ADMIN]);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('stores good files and rejects bad ones individually', async () => {
    const res = await upload(accountantA, [
      ['first.pdf', PDF],
      ['fake.pdf', Buffer.from('not a pdf')],
      ['notes.txt', Buffer.from('hello')],
      ['empty.pdf', Buffer.alloc(0)],
      ['huge.pdf', Buffer.alloc(10 * 1024 * 1024 + 1, 1)],
    ]).expect(200);
    const results = dataOf<UploadItem[]>(res);

    expect(results.map((r) => [r.status, r.error?.code ?? null])).toEqual([
      ['STORED', null],
      ['REJECTED', 'UNSUPPORTED_MEDIA_TYPE'],
      ['REJECTED', 'UNSUPPORTED_MEDIA_TYPE'],
      ['REJECTED', 'VALIDATION_FAILED'],
      ['REJECTED', 'PAYLOAD_TOO_LARGE'],
    ]);
    firstId = results[0].invoiceId!;
    expect(storage.objects.size).toBe(1);

    const invoice = await prisma.invoice.findUniqueOrThrow({
      where: { id: firstId },
      include: { document: true, jobs: true },
    });
    expect(invoice.organizationId).toBe(a.id);
    expect(invoice.processingStatus).toBe('QUEUED');
    expect(invoice.document!.storageKey).toBe(
      `org/${a.id}/invoices/${firstId}/${invoice.document!.sha256}`,
    );
    expect(invoice.jobs).toMatchObject([{ status: 'PENDING', attempt: 1 }]);
    expect(await actionsFor(firstId)).toEqual(
      expect.arrayContaining(['invoice.upload', 'invoice.process_queued']),
    );
  });

  it('warns about an identical file but still stores it', async () => {
    const res = await upload(accountantA, [['copy.pdf', PDF]]).expect(200);
    const [copy] = dataOf<UploadItem[]>(res);
    expect(copy.status).toBe('STORED');
    expect(copy.warnings).toMatchObject([
      { code: 'DUPLICATE_UPLOAD', matchedInvoiceId: firstId },
    ]);
    const detections = await prisma.duplicateDetection.findMany();
    expect(detections).toMatchObject([
      {
        invoiceId: copy.invoiceId,
        matchedInvoiceId: firstId,
        kind: 'EXACT_DOCUMENT',
        decision: 'PENDING',
      },
    ]);
    expect(await actionsFor(copy.invoiceId!)).toContain('duplicate.detected');
  });

  it('does not match the same bytes in another organization', async () => {
    const res = await upload(adminB, [['theirs.pdf', PDF]]).expect(200);
    expect(dataOf<UploadItem[]>(res)[0].warnings).toEqual([]);
  });

  it('refuses uploads without a file or without the capability', async () => {
    expect(codeOf(await upload(accountantA, []).expect(400))).toBe(
      'VALIDATION_FAILED',
    );
    await upload(approverA, [['x.pdf', OTHER_PDF]]).expect(403);
    await http().post('/api/invoices/upload').expect(401);
  });

  it('tells uploaders, and only them, the upload limits', async () => {
    const res = await get('/invoices/upload-limits', accountantA).expect(200);
    expect(dataOf(res)).toEqual({ maxUploadMb: 10, maxFiles: 20 });
    await get('/invoices/upload-limits', approverA).expect(403);
  });

  it('lists, searches, filters and pages within the organization', async () => {
    await upload(accountantA, [['second.pdf', OTHER_PDF]]).expect(200);

    const all = await get('/invoices?pageSize=2', approverA).expect(200);
    expect((all.body as { meta: unknown }).meta).toEqual({
      page: 1,
      pageSize: 2,
      total: 3,
    });
    const search = await get('/invoices?q=SECOND', accountantA).expect(200);
    expect(dataOf<Summary[]>(search)).toMatchObject([
      { fileName: 'second.pdf', displayStatus: 'UPLOADED' },
    ]);
    const failed = await get(
      '/invoices?displayStatus=FAILED',
      accountantA,
    ).expect(200);
    expect(dataOf<Summary[]>(failed)).toEqual([]);
    await get('/invoices?sort=passwordHash:asc', accountantA).expect(400);
    await get('/invoices?sort=vendorName:asc', accountantA).expect(200);
    await get('/invoices?sort=invoiceDate:desc', accountantA).expect(200);
    await get('/invoices?from=2026-02-01&to=2026-01-01', accountantA).expect(
      400,
    );
    await get('/invoices?amountMin=abc', accountantA).expect(400);
    await get('/invoices?organizationId=' + b.id, accountantA).expect(400);
  });

  it('returns detail, activity and the original document', async () => {
    const detail = await get(`/invoices/${firstId}`, approverA).expect(200);
    expect(dataOf(detail)).toMatchObject({
      id: firstId,
      processingStatus: 'QUEUED',
      validationStatus: null,
      providerMode: null,
      totalAmount: null,
      document: { fileName: 'first.pdf', mimeType: 'application/pdf' },
      latestJob: { attempt: 1, status: 'PENDING' },
      duplicates: { pending: 1, confirmed: 0 },
    });

    const file = await get(`/invoices/${firstId}/document`, approverA)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(file.body).toEqual(PDF);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toContain('inline');
    expect(file.headers['cache-control']).toBe('private, no-store');

    const signed = await get(
      `/invoices/${firstId}/document/signed-url`,
      approverA,
    ).expect(200);
    expect(dataOf(signed)).toMatchObject({ expiresIn: 60 });

    const activity = await get(
      `/invoices/${firstId}/activity`,
      accountantA,
    ).expect(200);
    const actions = dataOf<{ action: string }[]>(activity).map((i) => i.action);
    expect(actions).toContain('invoice.upload');
    expect(
      actions.filter((x) => x === 'invoice.document_accessed'),
    ).toHaveLength(2);
  });

  it('hides another organization from every invoice route', async () => {
    const paths = ['', '/activity', '/document', '/document/signed-url'];
    for (const path of paths) {
      const res = await get(`/invoices/${firstId}${path}`, adminB).expect(404);
      expect(codeOf(res)).toBe('NOT_FOUND');
    }
    await post(`/invoices/${firstId}/process`, adminB).expect(404);
    await post(`/invoices/${firstId}/retry`, adminB).expect(404);
    const list = await get('/invoices', adminB).expect(200);
    expect(dataOf<Summary[]>(list).map((i) => i.id)).not.toContain(firstId);
    await get('/invoices/not-a-uuid', adminB).expect(400);
  });

  it('queues idempotently and only retries failed invoices', async () => {
    const again = await post(`/invoices/${firstId}/process`, accountantA);
    expect(dataOf(again)).toMatchObject({ alreadyQueued: true, attempt: 1 });
    await post(`/invoices/${firstId}/process`, approverA).expect(403);

    await prisma.invoice.update({
      where: { id: firstId },
      data: { processingStatus: 'FAILED' },
    });
    await prisma.processingJob.updateMany({
      where: { invoiceId: firstId },
      data: { status: 'FAILED' },
    });
    const retry = await post(`/invoices/${firstId}/retry`, accountantA);
    expect(dataOf(retry)).toMatchObject({
      alreadyQueued: false,
      attempt: 2,
      processingStatus: 'QUEUED',
    });
    expect(await actionsFor(firstId)).toContain('invoice.retry');

    await prisma.invoice.update({
      where: { id: firstId },
      data: { processingStatus: 'SUCCEEDED' },
    });
    const done = await post(`/invoices/${firstId}/process`, accountantA);
    expect(done.status).toBe(409);
    expect(codeOf(done)).toBe('INVALID_STATE_TRANSITION');
  });

  it('reports the processing job with every attempt, newest first', async () => {
    const res = await get(`/invoices/${firstId}/job`, approverA).expect(200);
    expect(dataOf(res)).toMatchObject({
      processingStatus: 'SUCCEEDED',
      latest: { attempt: 2, status: 'PENDING', stage: 'STAGE_S3' },
      attempts: [{ attempt: 2 }, { attempt: 1, status: 'FAILED' }],
    });
    await get(`/invoices/${firstId}/job`, adminB).expect(404);

    const { id } = await prisma.invoice.create({
      data: { organizationId: a.id, isDemo: true },
    });
    const none = await get(`/invoices/${id}/job`, accountantA).expect(200);
    expect(dataOf(none)).toMatchObject({ latest: null, attempts: [] });
  });

  it('explains that a record without a document cannot be opened', async () => {
    const { id } = await prisma.invoice.create({
      data: { organizationId: a.id, isDemo: true },
    });
    await get(`/invoices/${id}`, accountantA).expect(200);
    await get(`/invoices/${id}/document`, accountantA).expect(404);
    await get(`/invoices/${id}/document/signed-url`, accountantA).expect(404);
    const process = await post(`/invoices/${id}/process`, accountantA);
    expect(process.status).toBe(409);
  });

  it('filters by display status exactly as the status is derived', async () => {
    const processing = [
      'UPLOADED',
      'QUEUED',
      'PROCESSING',
      'SUCCEEDED',
      'FAILED',
    ] as const;
    const review = ['NOT_REVIEWED', 'NEEDS_REVIEW', 'REVIEWED'] as const;
    const approval = ['PENDING', 'APPROVED', 'REJECTED'] as const;
    await prisma.invoice.createMany({
      data: processing.flatMap((processingStatus) =>
        review.flatMap((reviewStatus) =>
          approval.map((approvalStatus) => ({
            organizationId: b.id,
            processingStatus,
            reviewStatus,
            approvalStatus,
          })),
        ),
      ),
    });
    const rows = await prisma.invoice.findMany({
      where: { organizationId: b.id },
    });
    for (const status of DISPLAY_STATUSES) {
      const matched = await prisma.invoice.findMany({
        where: { AND: [{ organizationId: b.id }, displayStatusWhere(status)] },
        select: { id: true },
      });
      const expected = rows.filter((r) => invoiceDisplayStatus(r) === status);
      expect(matched.map((r) => r.id).sort()).toEqual(
        expected.map((r) => r.id).sort(),
      );
    }
  });
});
