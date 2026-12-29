// CLEANUP: remove the S3 staging copy. The results are saved by now, so a delete
// that keeps failing never fails the invoice (the bucket lifecycle rule remains).
import { Injectable, Logger } from '@nestjs/common';
import { ProcessingJob } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AiClient, AiServiceError } from '../ai-client';
import { StageHandler, StageOutcome } from '../worker/job-types';
import { toJobError } from './job-errors';

@Injectable()
export class CleanupStage implements StageHandler {
  readonly startsProcessing = true;
  private readonly logger = new Logger(CleanupStage.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiClient,
  ) {}

  async run(job: ProcessingJob): Promise<StageOutcome> {
    const where = {
      organizationId: job.organizationId,
      invoiceId: job.invoiceId,
    };
    const document = await this.prisma.invoiceDocument.findFirst({ where });
    const key = document?.s3StagingKey;
    if (!key || document.s3DeletedAt || !job.providerJobId) {
      return { type: 'done' };
    }
    try {
      await this.ai.deleteStaging(job.providerJobId, key);
      await this.prisma.invoiceDocument.updateMany({
        where,
        data: { s3DeletedAt: new Date() },
      });
    } catch (error) {
      if (!(error instanceof AiServiceError)) throw error;
      if (error.retryable && job.attempts < job.maxAttempts) {
        throw toJobError(error);
      }
      this.logger.warn(
        `Staged copy of invoice ${job.invoiceId} was not deleted: ${error.code}`,
      );
    }
    return { type: 'done' };
  }
}
