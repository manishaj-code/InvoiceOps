import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobStatus, ProcessingStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import type { Env } from '../common/config/env';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { extractionJobData } from '../extraction/job-factory';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { invoiceNotFound } from './invoice-query.service';
import { InvoiceStateService } from './invoice-state.service';

const ACTIVE_JOB: readonly JobStatus[] = ['PENDING', 'RUNNING', 'WAITING'];
const IN_FLIGHT: readonly ProcessingStatus[] = ['QUEUED', 'PROCESSING'];

export interface QueueResult {
  invoiceId: string;
  processingStatus: ProcessingStatus;
  jobId: string;
  attempt: number;
  /** True when a job was already in flight and nothing new was created. */
  alreadyQueued: boolean;
}

@Injectable()
export class InvoiceProcessingService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
    private readonly state: InvoiceStateService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** `retry` accepts only failed invoices; `process` also never-queued ones. */
  async queue(
    user: AuthUser,
    invoiceId: string,
    mode: 'process' | 'retry',
    context: RequestContext,
  ): Promise<QueueResult> {
    const { organizationId } = user;
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      select: {
        processingStatus: true,
        document: { select: { id: true } },
        jobs: { orderBy: { attempt: 'desc' }, take: 1 },
      },
    });
    if (!invoice) throw invoiceNotFound();
    if (!invoice.document) {
      throw new AppException(
        'CONFLICT',
        'This invoice has no stored document to process (demo seed record)',
      );
    }

    const from = invoice.processingStatus;
    const latest = invoice.jobs[0];
    if (
      IN_FLIGHT.includes(from) &&
      latest &&
      ACTIVE_JOB.includes(latest.status)
    ) {
      return {
        invoiceId,
        processingStatus: from,
        jobId: latest.id,
        attempt: latest.attempt,
        alreadyQueued: true,
      };
    }
    if (mode === 'retry' && from !== 'FAILED') {
      throw new AppException(
        'INVALID_STATE_TRANSITION',
        'Only failed invoices can be retried',
      );
    }
    this.state.assert('processing', from, 'QUEUED');

    const attempt = (latest?.attempt ?? 0) + 1;
    const job = await db.$transaction(async (tx) => {
      // Conditional on the status just read, so two requests queue only once.
      const moved = await tx.invoice.updateMany({
        where: { id: invoiceId, organizationId, processingStatus: from },
        data: { processingStatus: 'QUEUED' },
      });
      if (moved.count === 0) {
        throw new AppException(
          'CONFLICT',
          'The invoice changed while being queued; reload and try again',
        );
      }
      const created = await tx.processingJob.create({
        data: extractionJobData({
          organizationId,
          invoiceId,
          attempt,
          maxAttempts: this.config.get('JOB_MAX_ATTEMPTS', { infer: true }),
        }),
      });
      const base = {
        organizationId,
        actorId: user.userId,
        entityType: 'Invoice',
        entityId: invoiceId,
        correlationId: context.requestId,
        ip: context.ip,
      };
      if (from === 'FAILED') {
        await this.audit.log(
          {
            ...base,
            action: 'invoice.retry',
            before: { processingStatus: from },
            after: { attempt },
          },
          tx,
        );
      }
      await this.audit.log(
        {
          ...base,
          action: 'invoice.process_queued',
          after: { jobId: created.id, attempt },
        },
        tx,
      );
      return created;
    });

    return {
      invoiceId,
      processingStatus: 'QUEUED',
      jobId: job.id,
      attempt,
      alreadyQueued: false,
    };
  }
}
