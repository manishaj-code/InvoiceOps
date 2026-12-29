// AWS_LIVE=no: the real stage handlers and job runner against the test database and a fake
// AI service that answers the local route. Nothing here is a real extraction (that is the
// Python service's own suite); this proves how the backend runs, saves and recovers.
import { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { JobRunnerService } from '../src/extraction/worker/job-runner.service';
import { createTestApp } from './helpers/app';
import {
  FakeAiService,
  fakeError,
  fakeLocalResponse,
  fakeResult,
} from './helpers/fake-ai';
import { MemoryStorage } from './helpers/memory-storage';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const storage = new MemoryStorage();
const ai = new FakeAiService();

describe('extraction pipeline with AWS_LIVE=no', () => {
  let app: INestApplication<App>;
  let org: TestOrg;
  let previous: string | undefined;

  const runner = () => app.get(JobRunnerService);
  const jobOf = (id: string) =>
    prisma.processingJob.findUniqueOrThrow({ where: { id } });
  const invoiceOf = (id: string) =>
    prisma.invoice.findUniqueOrThrow({
      where: { id },
      include: { document: true, extractions: true },
    });

  async function createInvoice() {
    const invoice = await prisma.invoice.create({
      data: { organizationId: org.id, processingStatus: 'QUEUED' },
    });
    const storageKey = `test/${invoice.id}`;
    await storage.put(storageKey, Buffer.from('%PDF-1.4 synthetic'));
    await prisma.invoiceDocument.create({
      data: {
        organizationId: org.id,
        invoiceId: invoice.id,
        storageKey,
        fileName: 'synthetic.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 18,
        sha256: invoice.id,
      },
    });
    return { invoice, storageKey };
  }

  async function createJob(maxAttempts = 3, invoiceId?: string, attempt = 1) {
    const id = invoiceId ?? (await createInvoice()).invoice.id;
    return prisma.processingJob.create({
      data: { organizationId: org.id, invoiceId: id, maxAttempts, attempt },
    });
  }

  async function step(jobId: string) {
    await prisma.processingJob.update({
      where: { id: jobId },
      data: { nextRunAt: new Date(Date.now() - 1_000) },
    });
    await runner().runOnce('w1', 1);
    return jobOf(jobId);
  }

  beforeAll(async () => {
    previous = process.env.AWS_LIVE;
    process.env.AWS_LIVE = 'no';
    await ai.start();
    await truncateAll(prisma);
    ({ a: org } = await createTwoOrgs(prisma));
    app = await createTestApp({ storage });
  });

  beforeEach(async () => {
    ai.reset();
    await prisma.processingJob.deleteMany();
  });

  afterAll(async () => {
    await app.close();
    await ai.stop();
    await prisma.$disconnect();
    if (previous === undefined) delete process.env.AWS_LIVE;
    else process.env.AWS_LIVE = previous;
  });

  it('runs the whole job without polling, staging or a model call', async () => {
    const job = await createJob();

    const started = await step(job.id);
    expect(started).toMatchObject({
      stage: 'NORMALIZE',
      providerMode: 'LOCAL',
      providerJobId: `local-${job.jobToken}`,
      deadlineAt: null,
    });
    const [sent] = ai.callsTo('POST', '/internal/local/extractions');
    expect(sent.path).toContain(`jobToken=${job.jobToken}`);
    expect(sent.path).toContain('mimeType=application%2Fpdf');
    expect(sent.body).toBe('%PDF-1.4 synthetic'); // the raw document, read from storage
    const stored = await invoiceOf(job.invoiceId);
    expect(stored.extractions).toHaveLength(1);
    expect(stored.extractions[0]).toMatchObject({
      providerMode: 'LOCAL',
      providerJobId: `local-${job.jobToken}`,
      operation: 'LOCAL_EXTRACT',
      pagesComplete: true,
      pageCount: 1,
    });
    expect(stored.document).toMatchObject({ s3StagingKey: null, pageCount: 1 });

    expect(await step(job.id)).toMatchObject({ stage: 'PERSIST' });
    const [extraction] = (await invoiceOf(job.invoiceId)).extractions;
    expect(extraction).toMatchObject({
      normalizeState: 'UNAVAILABLE',
      normalizeMeta: { reason: 'LOCAL_MODE' },
    });

    expect(await step(job.id)).toMatchObject({ stage: 'CLEANUP' });
    expect(await step(job.id)).toMatchObject({ status: 'SUCCEEDED' });

    expect(await invoiceOf(job.invoiceId)).toMatchObject({
      processingStatus: 'SUCCEEDED',
      reviewStatus: 'NEEDS_REVIEW',
    });
    const fields = await prisma.invoiceField.findMany({
      where: { invoiceId: job.invoiceId },
    });
    expect(fields).toMatchObject([
      {
        fieldKey: 'amount.total',
        currentValue: '100.00',
        source: 'LOCAL_OCR',
        confidence: null,
        evidence: { origin: 'TEXT_LAYER' },
      },
    ]);
    // None of the AWS-only calls happened.
    expect(ai.callsTo('GET', 'expense-jobs')).toHaveLength(0);
    expect(ai.callsTo('POST', 'bedrock')).toHaveLength(0);
    expect(ai.callsTo('DELETE', 'staging')).toHaveLength(0);
    expect(ai.callsTo('POST', 'textract')).toHaveLength(0);
  });

  it('defers a busy service without spending a try, then continues', async () => {
    ai.replies.local = fakeError(503, 'LOCAL_BUSY', true);
    const job = await createJob();

    expect(await step(job.id)).toMatchObject({
      status: 'WAITING',
      attempts: 0,
      lastError: 'Fake LOCAL_BUSY',
    });
    expect((await invoiceOf(job.invoiceId)).processingStatus).toBe(
      'PROCESSING',
    );

    ai.replies.local = new FakeAiService().replies.local;
    expect(await step(job.id)).toMatchObject({ stage: 'NORMALIZE' });
    expect(ai.callsTo('POST', '/internal/local/extractions')).toHaveLength(2);
  });

  it('fails a document the service refuses for good, and keeps the original', async () => {
    ai.replies.local = fakeError(422, 'LOCAL_TOO_MANY_PAGES', false);
    const { invoice, storageKey } = await createInvoice();
    const job = await createJob(3, invoice.id);

    expect(await step(job.id)).toMatchObject({
      status: 'FAILED',
      lastError: 'LOCAL_TOO_MANY_PAGES: Fake LOCAL_TOO_MANY_PAGES',
    });
    expect((await invoiceOf(invoice.id)).processingStatus).toBe('FAILED');
    expect(
      await prisma.invoiceExtraction.count({
        where: { invoiceId: invoice.id },
      }),
    ).toBe(0);
    expect(storage.objects.has(storageKey)).toBe(true); // ready for a manual retry
    const audit = await prisma.auditLog.findMany({
      where: { entityId: invoice.id, action: 'invoice.process_failed' },
    });
    expect(audit).toHaveLength(1);
    expect(ai.callsTo('POST', '/internal/local/extractions')).toHaveLength(1);
  });

  it('retries a transient failure a bounded number of times, never succeeding early', async () => {
    ai.replies.local = fakeError(503, 'LOCAL_WORKER_FAILED', true);
    const job = await createJob(2);

    expect(await step(job.id)).toMatchObject({
      status: 'PENDING',
      attempts: 1,
    });
    expect(await step(job.id)).toMatchObject({ status: 'DEAD' });
    expect(await invoiceOf(job.invoiceId)).toMatchObject({
      processingStatus: 'FAILED',
    });
    expect(ai.callsTo('POST', '/internal/local/extractions')).toHaveLength(2);
  });

  it('does not read the document again when the result was saved but the move was lost', async () => {
    const job = await createJob();
    await step(job.id);
    // The lease was lost after the save: the job is claimed again at the start stage.
    await prisma.processingJob.update({
      where: { id: job.id },
      data: {
        stage: 'START_TEXTRACT',
        providerMode: null,
        providerJobId: null,
      },
    });

    expect(await step(job.id)).toMatchObject({
      stage: 'NORMALIZE',
      providerMode: 'LOCAL',
    });
    expect(ai.callsTo('POST', '/internal/local/extractions')).toHaveLength(1);
    expect(
      await prisma.invoiceExtraction.count({
        where: { invoiceId: job.invoiceId },
      }),
    ).toBe(1);
  });

  it('reads the stored original again for a retry (a new attempt), with no new upload', async () => {
    const first = await createJob();
    await step(first.id);
    const second = await createJob(3, first.invoiceId, 2);

    expect(await step(second.id)).toMatchObject({ stage: 'NORMALIZE' });
    expect(ai.callsTo('POST', '/internal/local/extractions')).toHaveLength(2);
    expect(
      await prisma.invoiceExtraction.findMany({
        where: { invoiceId: first.invoiceId },
        orderBy: { attempt: 'asc' },
        select: { attempt: true, providerMode: true },
      }),
    ).toEqual([
      { attempt: 1, providerMode: 'LOCAL' },
      { attempt: 2, providerMode: 'LOCAL' },
    ]);
  });

  it('sends an OCR-read amount to review however confident the engine was', async () => {
    const mapped = fakeLocalResponse.mapped;
    ai.replies.local = {
      status: 200,
      body: {
        ...fakeLocalResponse,
        mapped: {
          ...mapped,
          fields: mapped.fields.map((f) => ({
            ...f,
            origin: 'OCR',
            confidence: 97.5,
          })),
        },
      },
    };
    const job = await createJob();
    for (let pass = 0; pass < 4; pass += 1) await step(job.id);

    const [field] = await prisma.invoiceField.findMany({
      where: { invoiceId: job.invoiceId },
    });
    expect(field).toMatchObject({
      fieldKey: 'amount.total',
      source: 'LOCAL_OCR',
      reviewRequired: true,
      evidence: { origin: 'OCR' },
    });
    expect(Number(field.confidence)).toBeCloseTo(97.5);
  });

  it('persists line items once, even when the persist stage runs again', async () => {
    const cell = (row: number, type: string, rawText: string) => ({
      ref: `r${row}-${type}`,
      type,
      rawText,
      page: 1,
      bbox: { left: 0.1, top: 0.3 + row / 50, width: 0.1, height: 0.01 },
      confidence: null,
      origin: 'TEXT_LAYER',
    });
    ai.replies.local = {
      status: 200,
      body: {
        ...fakeLocalResponse,
        mapped: {
          ...fakeLocalResponse.mapped,
          lineItems: [1, 2].map((row) => ({
            lineNo: row,
            cells: [
              cell(row, 'ITEM', `Item ${row}`),
              cell(row, 'QUANTITY', '2'),
              cell(row, 'UNIT_PRICE', '25.00'),
              cell(row, 'PRICE', '50.00'),
            ],
          })),
        },
      },
    };
    const job = await createJob();
    for (let pass = 0; pass < 4; pass += 1) await step(job.id);
    const lines = () =>
      prisma.invoiceLineItem.findMany({
        where: { invoiceId: job.invoiceId },
        orderBy: { lineNo: 'asc' },
      });

    expect(await lines()).toMatchObject([
      {
        lineNo: 1,
        description: 'Item 1',
        source: 'LOCAL_OCR',
        reviewRequired: false,
      },
      {
        lineNo: 2,
        description: 'Item 2',
        source: 'LOCAL_OCR',
        reviewRequired: false,
      },
    ]);

    // The persist stage is claimed again (a lease was lost): one set of rows remains.
    await prisma.processingJob.update({
      where: { id: job.id },
      data: { status: 'PENDING', stage: 'PERSIST', attempts: 0 },
    });
    await step(job.id);
    expect(await lines()).toHaveLength(2);
  });

  it('keeps the contract the service was tested against', () => {
    expect(fakeLocalResponse.mapped.providerMode).toBe('LOCAL');
    expect(fakeResult.providerMode).toBe('DEMO'); // the shared fixture is not mutated
  });
});
