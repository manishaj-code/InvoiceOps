// Job claiming, leases and stage outcomes against the real database.
import { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { App } from 'supertest/types';
import { JobQueueService } from '../src/extraction/worker/job-queue.service';
import { JobRunnerService } from '../src/extraction/worker/job-runner.service';
import {
  NonRetryableJobError,
  RetryableJobError,
} from '../src/extraction/worker/job-types';
import { StageRegistry } from '../src/extraction/worker/stage-registry';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

describe('processing worker', () => {
  let app: INestApplication<App>;
  let org: TestOrg;
  let queue: JobQueueService;
  let runner: JobRunnerService;
  let stages: StageRegistry;

  async function createJob(
    data: Partial<Prisma.ProcessingJobUncheckedCreateInput> = {},
  ) {
    const invoice = await prisma.invoice.create({
      data: { organizationId: org.id, processingStatus: 'QUEUED' },
    });
    return prisma.processingJob.create({
      data: { organizationId: org.id, invoiceId: invoice.id, ...data },
    });
  }
  const jobOf = (id: string) =>
    prisma.processingJob.findUniqueOrThrow({ where: { id } });
  const invoiceOf = (id: string) =>
    prisma.invoice.findUniqueOrThrow({ where: { id } });
  const actionsFor = async (invoiceId: string) =>
    (await prisma.auditLog.findMany({ where: { entityId: invoiceId } })).map(
      (entry) => entry.action,
    );

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a: org } = await createTwoOrgs(prisma));
    app = await createTestApp();
    queue = app.get(JobQueueService);
    runner = app.get(JobRunnerService);
    stages = app.get(StageRegistry);
  });

  beforeEach(async () => {
    await prisma.processingJob.deleteMany();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('keeps a deferred job queued without pretending to process it', async () => {
    stages.register('STAGE_S3', {
      startsProcessing: false,
      run: () =>
        Promise.resolve({ type: 'wait', delayMs: 300_000, reason: 'later' }),
    });
    const job = await createJob();
    expect(await runner.runOnce('w1', 5)).toBe(1);

    const after = await jobOf(job.id);
    expect(after).toMatchObject({
      status: 'WAITING',
      lastError: 'later',
      lockedBy: null,
      attempts: 0,
    });
    expect(after.nextRunAt.getTime()).toBeGreaterThan(Date.now() + 60_000);
    expect((await invoiceOf(job.invoiceId)).processingStatus).toBe('QUEUED');
    expect(await runner.runOnce('w1', 5)).toBe(0);
  });

  it('gives each job to only one of two concurrent claimers', async () => {
    const jobs = await Promise.all([1, 2, 3, 4, 5, 6].map(() => createJob()));
    const [first, second] = await Promise.all([
      queue.claim('w1', 6),
      queue.claim('w2', 6),
    ]);
    const claimed = [...first, ...second].map((job) => job.id);
    expect(claimed.sort()).toEqual(jobs.map((job) => job.id).sort());
    expect(new Set(claimed).size).toBe(6);
  });

  it('reclaims a job only after its lease expires', async () => {
    const job = await createJob();
    const [claimed] = await queue.claim('dead-worker', 1);
    expect(claimed).toMatchObject({ lockedBy: 'dead-worker', attempts: 1 });
    expect(await queue.claim('w2', 1)).toEqual([]);

    await prisma.processingJob.update({
      where: { id: job.id },
      data: { leaseUntil: new Date(Date.now() - 1_000) },
    });
    const [reclaimed] = await queue.claim('w2', 1);
    expect(reclaimed).toMatchObject({ lockedBy: 'w2', attempts: 2 });
    // The first worker can no longer write to it.
    expect(
      await queue.update(claimed, 'dead-worker', { status: 'SUCCEEDED' }),
    ).toBe(false);
  });

  it('advances stages, backs off on errors and then gives up', async () => {
    stages.register('STAGE_S3', {
      startsProcessing: true,
      run: () => Promise.resolve({ type: 'next', stage: 'START_TEXTRACT' }),
    });
    stages.register('START_TEXTRACT', {
      startsProcessing: true,
      run: () => Promise.reject(new RetryableJobError('provider unavailable')),
    });
    const job = await createJob({ maxAttempts: 2 });

    await runner.runOnce('w1', 1);
    expect(await jobOf(job.id)).toMatchObject({
      status: 'PENDING',
      stage: 'START_TEXTRACT',
    });
    expect((await invoiceOf(job.invoiceId)).processingStatus).toBe(
      'PROCESSING',
    );

    await runner.runOnce('w1', 1);
    const backedOff = await jobOf(job.id);
    expect(backedOff).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      lastError: 'provider unavailable',
    });
    expect(backedOff.nextRunAt.getTime()).toBeGreaterThan(Date.now());

    await prisma.processingJob.update({
      where: { id: job.id },
      data: { nextRunAt: new Date(Date.now() - 1_000) },
    });
    await runner.runOnce('w1', 1);
    expect(await jobOf(job.id)).toMatchObject({ status: 'DEAD' });
    expect((await invoiceOf(job.invoiceId)).processingStatus).toBe('FAILED');
    expect(await actionsFor(job.invoiceId)).toEqual(
      expect.arrayContaining([
        'invoice.process_started',
        'invoice.process_failed',
      ]),
    );
  });

  it('never shows the message of an unexpected error', async () => {
    stages.register('NORMALIZE', {
      startsProcessing: true,
      run: () => Promise.reject(new Error('connect db-host.internal:5432')),
    });
    const job = await createJob({ stage: 'NORMALIZE' });
    await runner.runOnce('w1', 1);
    expect((await jobOf(job.id)).lastError).toBe(
      'Processing failed unexpectedly',
    );
  });

  it('fails at once on a non-retryable error or a passed deadline', async () => {
    stages.register('NORMALIZE', {
      startsProcessing: true,
      run: () => Promise.reject(new NonRetryableJobError('bad document')),
    });
    const bad = await createJob({ stage: 'NORMALIZE' });
    const late = await createJob({
      stage: 'NORMALIZE',
      deadlineAt: new Date(Date.now() - 1_000),
    });
    await runner.runOnce('w1', 5);

    expect(await jobOf(bad.id)).toMatchObject({
      status: 'FAILED',
      lastError: 'bad document',
    });
    expect(await jobOf(late.id)).toMatchObject({
      status: 'FAILED',
      lastError: 'Processing timed out',
    });
    expect((await invoiceOf(late.invoiceId)).processingStatus).toBe('FAILED');
  });
});
