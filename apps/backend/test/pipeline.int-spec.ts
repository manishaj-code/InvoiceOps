// The real stage handlers against the test database and a fake AI service.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { InvoiceEvents } from '../src/extraction/invoice-events';
import { JobQueueService } from '../src/extraction/worker/job-queue.service';
import { JobRunnerService } from '../src/extraction/worker/job-runner.service';
import { createTestApp } from './helpers/app';
import {
  FakeAiService,
  fakeError,
  fakeResult,
  pending,
} from './helpers/fake-ai';
import { MemoryStorage } from './helpers/memory-storage';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const storage = new MemoryStorage();
const ai = new FakeAiService();

describe('extraction pipeline', () => {
  let app: INestApplication<App>;
  let org: TestOrg;

  const runner = () => app.get(JobRunnerService);
  const jobOf = (id: string) =>
    prisma.processingJob.findUniqueOrThrow({ where: { id } });
  const invoiceOf = (id: string) =>
    prisma.invoice.findUniqueOrThrow({
      where: { id },
      include: { document: true, extractions: true },
    });

  async function createJob(maxAttempts = 3) {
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
    return prisma.processingJob.create({
      data: { organizationId: org.id, invoiceId: invoice.id, maxAttempts },
    });
  }

  /** Makes a waiting job due, then runs one pass. */
  async function step(jobId: string) {
    await prisma.processingJob.update({
      where: { id: jobId },
      data: { nextRunAt: new Date(Date.now() - 1_000) },
    });
    await runner().runOnce('w1', 1);
    return jobOf(jobId);
  }

  beforeAll(async () => {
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
  });

  it('continues from the stored job id after the worker is replaced', async () => {
    ai.replies.poll = pending;
    const job = await createJob();

    const started = await step(job.id);
    expect(started).toMatchObject({
      stage: 'POLL_TEXTRACT',
      providerJobId: 'fake-job-1',
      providerMode: 'DEMO',
    });
    expect(started.deadlineAt!.getTime()).toBeGreaterThan(Date.now());
    const [start] = ai.callsTo('POST', 'expense-jobs');
    expect(start.secret).toBe(process.env.INTERNAL_SERVICE_SECRET);
    expect(start.body).toContain(job.jobToken);
    expect(await step(job.id)).toMatchObject({
      status: 'WAITING',
      stage: 'POLL_TEXTRACT',
      lastError: null,
    });

    // The worker dies while holding the job; a new process takes over.
    await prisma.processingJob.update({
      where: { id: job.id },
      data: { nextRunAt: new Date(Date.now() - 1_000) },
    });
    await app.get(JobQueueService).claim('dead-worker', 1);
    await app.close();
    await prisma.processingJob.update({
      where: { id: job.id },
      data: { leaseUntil: new Date(Date.now() - 1_000) },
    });
    app = await createTestApp({ storage });
    ai.replies.poll = new FakeAiService().replies.poll;

    await runner().runOnce('w2', 1);
    expect(await jobOf(job.id)).toMatchObject({
      stage: 'NORMALIZE',
      deadlineAt: null,
    });
    expect(ai.callsTo('POST', 'expense-jobs')).toHaveLength(1);
    expect(ai.callsTo('GET', 'fake-job-1')).toHaveLength(2);
  });

  it('stores the result and normalization before persisting', async () => {
    const job = await createJob();
    for (let pass = 0; pass < 2; pass += 1) await step(job.id);

    expect(await step(job.id)).toMatchObject({ stage: 'PERSIST' });
    const invoice = await invoiceOf(job.invoiceId);
    expect(invoice.processingStatus).toBe('PROCESSING');
    expect(invoice.document).toMatchObject({
      pageCount: 1,
      s3StagingKey: 'staging/fake/key.pdf',
      s3DeletedAt: null,
    });
    expect(invoice.extractions).toHaveLength(1);
    expect(invoice.extractions[0]).toMatchObject({
      providerMode: 'DEMO',
      providerJobId: 'fake-job-1',
      operation: 'DEMO_FIXTURE',
      pagesComplete: true,
      normalizeState: 'SUCCEEDED',
      bedrockModelId: 'fake',
      rawResponse: fakeResult,
    });
    const [sent] = ai.callsTo('POST', 'bedrock');
    expect(JSON.parse(sent.body)).toMatchObject({
      result: { rawPages: [] },
      context: { defaultCurrency: 'USD', dateFormatHint: 'MDY' },
    });
  });

  it('persists, deletes the staged copy and sends the invoice to review', async () => {
    const processed: string[] = [];
    app.get(InvoiceEvents).onProcessed((event) => {
      processed.push(event.invoiceId);
      return Promise.resolve();
    });
    const job = await createJob();
    for (let pass = 0; pass < 4; pass += 1) await step(job.id);

    expect(await step(job.id)).toMatchObject({ status: 'SUCCEEDED' });
    expect(processed).toEqual([job.invoiceId]);
    const fields = await prisma.invoiceField.findMany({
      where: { invoiceId: job.invoiceId },
    });
    expect(fields).toMatchObject([
      { fieldKey: 'amount.total', currentValue: '100.00', bbox: null },
    ]);
    const invoice = await invoiceOf(job.invoiceId);
    expect(invoice).toMatchObject({
      processingStatus: 'SUCCEEDED',
      reviewStatus: 'NEEDS_REVIEW',
    });
    expect(invoice.document!.s3DeletedAt).not.toBeNull();
    expect(ai.callsTo('DELETE', 'staging')[0].path).toContain(
      `key=${encodeURIComponent('staging/fake/key.pdf')}`,
    );
    const actions = await prisma.auditLog.findMany({
      where: { entityId: job.invoiceId },
    });
    expect(actions.map((entry) => entry.action).sort()).toEqual([
      'invoice.extraction_saved',
      'invoice.process_started',
      'invoice.process_succeeded',
      'invoice.validated',
    ]);
  });

  it('continues without normalization when no model is configured', async () => {
    ai.replies.normalize = fakeError(503, 'BEDROCK_NOT_CONFIGURED', false);
    const job = await createJob();
    for (let pass = 0; pass < 2; pass += 1) await step(job.id);

    expect(await step(job.id)).toMatchObject({ stage: 'PERSIST' });
    const [extraction] = (await invoiceOf(job.invoiceId)).extractions;
    expect(extraction.normalizeState).toBe('UNAVAILABLE');
  });

  it('retries a failing model, then records the failure and continues', async () => {
    ai.replies.normalize = fakeError(503, 'PROVIDER_UNAVAILABLE', true);
    const job = await createJob(2);
    for (let pass = 0; pass < 2; pass += 1) await step(job.id);

    expect(await step(job.id)).toMatchObject({
      status: 'PENDING',
      stage: 'NORMALIZE',
      lastError: 'PROVIDER_UNAVAILABLE: Fake PROVIDER_UNAVAILABLE',
    });
    expect(await step(job.id)).toMatchObject({ stage: 'PERSIST' });
    const [extraction] = (await invoiceOf(job.invoiceId)).extractions;
    expect(extraction.normalizeState).toBe('FAILED');
    // TC-JOB-06: what Textract read is kept when the model step fails.
    expect(extraction.rawResponse).toEqual(fakeResult);
  });

  it('retries only what the service marks retryable', async () => {
    ai.replies.start = fakeError(503, 'PROVIDER_UNAVAILABLE', true);
    const busy = await createJob();
    expect(await step(busy.id)).toMatchObject({
      status: 'PENDING',
      attempts: 1,
    });

    ai.replies.start = fakeError(503, 'AWS_NOT_CONFIGURED', false);
    expect(await step(busy.id)).toMatchObject({
      status: 'FAILED',
      lastError: 'AWS_NOT_CONFIGURED: Fake AWS_NOT_CONFIGURED',
    });
    expect((await invoiceOf(busy.invoiceId)).processingStatus).toBe('FAILED');
  });

  it('tells signed-in users which provider mode is active', async () => {
    const server = app.getHttpServer();
    await request(server).get('/api/extraction/provider').expect(401);
    const token = await loginAs(app, org.users.APPROVER);
    const res = await request(server)
      .get('/api/extraction/provider')
      .set('Authorization', token)
      .expect(200);
    expect(res.body).toEqual({ data: { mode: 'DEMO' } });
  });
});
