import { Injectable, Logger } from '@nestjs/common';
import { ProcessingJob } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { scrubText } from '../../common/logger/logger';
import { PrismaService } from '../../prisma/prisma.service';
import { backoffMs } from './backoff';
import { JobQueueService, LEASE_MS } from './job-queue.service';
import { JobError, NonRetryableJobError, StageOutcome } from './job-types';
import { StageRegistry } from './stage-registry';

const RELEASED = { lockedBy: null, leaseUntil: null } as const;
const MAX_ERROR_LENGTH = 500;
const UNEXPECTED_FAILURE = 'Processing failed unexpectedly';

/** Claims due jobs and applies the outcome of their current stage. */
@Injectable()
export class JobRunnerService {
  private readonly logger = new Logger(JobRunnerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: JobQueueService,
    private readonly stages: StageRegistry,
    private readonly audit: AuditService,
  ) {}

  /** One pass over the queue; returns the number of jobs handled. */
  async runOnce(workerId: string, limit: number): Promise<number> {
    const jobs = await this.queue.claim(workerId, limit);
    await Promise.all(jobs.map((job) => this.handle(job, workerId)));
    return jobs.length;
  }

  private async handle(job: ProcessingJob, workerId: string): Promise<void> {
    const heartbeat = setInterval(() => {
      this.queue.heartbeat(job, workerId).catch((error: Error) => {
        this.logger.warn(
          `Heartbeat failed for job ${job.id}: ${error.message}`,
        );
      });
    }, LEASE_MS / 3);
    try {
      await this.execute(job, workerId);
    } catch (error) {
      await this.onError(job, workerId, error as Error);
    } finally {
      clearInterval(heartbeat);
    }
  }

  private async execute(job: ProcessingJob, workerId: string): Promise<void> {
    // Reachable only when a worker died mid-run on the last allowed try.
    if (job.attempts > job.maxAttempts) {
      await this.fail(job, workerId, 'DEAD', 'Processing stopped repeatedly');
      return;
    }
    if (job.deadlineAt && job.deadlineAt.getTime() < Date.now()) {
      await this.fail(job, workerId, 'FAILED', 'Processing timed out');
      return;
    }
    const handler = this.stages.get(job.stage);
    if (handler.startsProcessing) await this.markStarted(job);
    await this.apply(job, workerId, await handler.run(job));
  }

  private async apply(
    job: ProcessingJob,
    workerId: string,
    outcome: StageOutcome,
  ): Promise<void> {
    if (outcome.type === 'done') {
      await this.succeed(job, workerId);
      return;
    }
    // Progress and deferrals are not failed tries, so the count starts again.
    const released = { ...RELEASED, attempts: 0 };
    const data =
      outcome.type === 'next'
        ? {
            ...outcome.patch,
            ...released,
            status: 'PENDING' as const,
            stage: outcome.stage,
            nextRunAt: new Date(),
            lastError: null,
          }
        : {
            ...released,
            status: 'WAITING' as const,
            nextRunAt: new Date(Date.now() + outcome.delayMs),
            lastError: outcome.reason ?? null,
          };
    if (!(await this.queue.update(job, workerId, data))) {
      this.logger.warn(`Lease lost for job ${job.id}; outcome discarded`);
    }
  }

  private async onError(
    job: ProcessingJob,
    workerId: string,
    error: Error,
  ): Promise<void> {
    const detail = scrubText(error.message).slice(0, MAX_ERROR_LENGTH);
    this.logger.error(
      `Job ${job.id} (invoice ${job.invoiceId}, stage ${job.stage}, try ${job.attempts}): ${detail}`,
    );
    // The API returns lastError, so only messages written for users go there.
    const message = error instanceof JobError ? detail : UNEXPECTED_FAILURE;
    try {
      if (error instanceof NonRetryableJobError) {
        await this.fail(job, workerId, 'FAILED', message);
      } else if (job.attempts >= job.maxAttempts) {
        await this.fail(job, workerId, 'DEAD', message);
      } else {
        await this.queue.update(job, workerId, {
          ...RELEASED,
          status: 'PENDING',
          nextRunAt: new Date(Date.now() + backoffMs(job.attempts)),
          lastError: message,
        });
      }
    } catch (failure) {
      // The lease will expire and the job will be claimed again.
      this.logger.error(
        `Could not record the failure of job ${job.id}: ${(failure as Error).message}`,
      );
    }
  }

  private async markStarted(job: ProcessingJob): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.invoice.updateMany({
        where: {
          id: job.invoiceId,
          organizationId: job.organizationId,
          processingStatus: 'QUEUED',
        },
        data: { processingStatus: 'PROCESSING' },
      });
      if (moved.count === 0) return;
      await this.audit.log(
        this.auditEntry(job, 'invoice.process_started', {}),
        tx,
      );
    });
  }

  /** Job and invoice finish together, and the result goes to review. */
  private async succeed(job: ProcessingJob, workerId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const owned = await this.queue.update(
        job,
        workerId,
        { ...RELEASED, status: 'SUCCEEDED', lastError: null },
        tx,
      );
      if (!owned) return;
      await tx.invoice.updateMany({
        where: {
          id: job.invoiceId,
          organizationId: job.organizationId,
          processingStatus: 'PROCESSING',
        },
        data: { processingStatus: 'SUCCEEDED', reviewStatus: 'NEEDS_REVIEW' },
      });
      await this.audit.log(
        this.auditEntry(job, 'invoice.process_succeeded', {}),
        tx,
      );
    });
  }

  /** Terminal failure: job and invoice change together, or neither does. */
  private async fail(
    job: ProcessingJob,
    workerId: string,
    status: 'FAILED' | 'DEAD',
    message: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const owned = await this.queue.update(
        job,
        workerId,
        { ...RELEASED, status, lastError: message },
        tx,
      );
      if (!owned) return;
      await tx.invoice.updateMany({
        where: {
          id: job.invoiceId,
          organizationId: job.organizationId,
          processingStatus: { in: ['QUEUED', 'PROCESSING'] },
        },
        data: { processingStatus: 'FAILED' },
      });
      await this.audit.log(
        this.auditEntry(job, 'invoice.process_failed', { error: message }),
        tx,
      );
    });
  }

  private auditEntry(
    job: ProcessingJob,
    action:
      | 'invoice.process_started'
      | 'invoice.process_succeeded'
      | 'invoice.process_failed',
    details: Record<string, string>,
  ) {
    return {
      organizationId: job.organizationId,
      actorId: null,
      action,
      entityType: 'Invoice',
      entityId: job.invoiceId,
      after: { jobId: job.id, attempt: job.attempt, ...details },
      correlationId: job.id,
    };
  }
}
