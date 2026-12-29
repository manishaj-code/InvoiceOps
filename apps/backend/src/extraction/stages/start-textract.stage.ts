// STAGE_S3 and START_TEXTRACT: the service stages the file and starts the job in
// one call. Its job id is stored with the stage change, before any polling.
import { buffer } from 'node:stream/consumers';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProcessingJob } from '@prisma/client';
import type { Env } from '../../common/config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { AiClient } from '../ai-client';
import {
  NonRetryableJobError,
  StageHandler,
  StageOutcome,
} from '../worker/job-types';
import { toJobError } from './job-errors';

@Injectable()
export class StartTextractStage implements StageHandler {
  readonly startsProcessing = true;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly ai: AiClient,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async run(job: ProcessingJob): Promise<StageOutcome> {
    const where = {
      organizationId: job.organizationId,
      invoiceId: job.invoiceId,
    };
    const document = await this.prisma.invoiceDocument.findFirst({ where });
    if (!document) {
      throw new NonRetryableJobError('This invoice has no stored document');
    }
    const data = await buffer(
      await this.storage.getStream(document.storageKey),
    );

    const started = await this.ai
      .startExpenseJob({
        data,
        fileName: document.fileName,
        mimeType: document.mimeType,
        // Stable per job, so a repeated start returns the same Textract job.
        jobToken: job.jobToken,
        jobTag: job.invoiceId,
      })
      .catch((error: unknown) => {
        throw toJobError(error);
      });

    await this.prisma.invoiceDocument.updateMany({
      where,
      data: { s3StagingKey: started.stagingKey, s3DeletedAt: null },
    });
    const maxWait = this.config.get('TEXTRACT_MAX_WAIT_SECONDS', {
      infer: true,
    });
    return {
      type: 'next',
      stage: 'POLL_TEXTRACT',
      patch: {
        providerJobId: started.providerJobId,
        providerMode: started.providerMode,
        deadlineAt: new Date(Date.now() + maxWait * 1000),
      },
    };
  }
}
