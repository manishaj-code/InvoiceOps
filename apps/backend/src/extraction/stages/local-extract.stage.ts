// STAGE_S3 and START_TEXTRACT when AWS_LIVE=no: the AI service reads the document in
// memory and answers with the complete result, so the job skips polling (docs/31).
// The original is re-read from Supabase Storage on every run, so a retry never needs a
// new upload, and nothing is staged anywhere.
import { buffer } from 'node:stream/consumers';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProcessingJob } from '@prisma/client';
import type { Env } from '../../common/config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { AiClient, AiServiceError } from '../ai-client';
import { ExtractionStore } from '../extraction-store.service';
import {
  NonRetryableJobError,
  StageHandler,
  StageOutcome,
} from '../worker/job-types';
import { toJobError } from './job-errors';

/** The service is full or already has this job: a deferral, not a failed try. */
const DEFERRED_CODES: ReadonlySet<string> = new Set([
  'LOCAL_BUSY',
  'LOCAL_IN_PROGRESS',
]);
const DEFERRED_RETRY_MS = 5_000;

export const localJobId = (job: ProcessingJob): string =>
  `local-${job.jobToken}`;

@Injectable()
export class LocalExtractStage implements StageHandler {
  readonly startsProcessing = true;
  private readonly logger = new Logger(LocalExtractStage.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly ai: AiClient,
    private readonly store: ExtractionStore,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async run(job: ProcessingJob): Promise<StageOutcome> {
    // A lease lost after the save leaves a complete result: carry on, do not read again.
    if (await this.store.hasCompleteLocalResult(job)) return this.advance(job);

    const document = await this.prisma.invoiceDocument.findFirst({
      where: { organizationId: job.organizationId, invoiceId: job.invoiceId },
    });
    if (!document) {
      throw new NonRetryableJobError('This invoice has no stored document');
    }
    const data = await buffer(
      await this.storage.getStream(document.storageKey),
    );

    let response;
    try {
      response = await this.ai.extractLocal({
        data,
        mimeType: document.mimeType,
        jobToken: job.jobToken,
      });
    } catch (error) {
      if (error instanceof AiServiceError && DEFERRED_CODES.has(error.code)) {
        return this.defer(job, error);
      }
      throw toJobError(error);
    }

    // Never record a partial read as a finished extraction.
    if (!response.complete || response.pageCount < 1) {
      throw new NonRetryableJobError(
        'The document was only partly read, so nothing was saved',
      );
    }
    await this.store.saveResult(
      { ...job, providerJobId: localJobId(job) },
      response.mapped,
      response.complete,
    );
    return this.advance(job);
  }

  /** Waiting is bounded: past the provider wait limit the job fails and can be retried. */
  private defer(job: ProcessingJob, error: AiServiceError): StageOutcome {
    const limitMs =
      this.config.get('TEXTRACT_MAX_WAIT_SECONDS', { infer: true }) * 1000;
    if (job.startedAt && Date.now() - job.startedAt.getTime() > limitMs) {
      throw new NonRetryableJobError(
        'The extraction service stayed busy; try again later',
      );
    }
    this.logger.log(`Job ${job.id} deferred: ${error.code}`);
    return { type: 'wait', delayMs: DEFERRED_RETRY_MS, reason: error.message };
  }

  private advance(job: ProcessingJob): StageOutcome {
    return {
      type: 'next',
      stage: 'NORMALIZE',
      patch: {
        providerJobId: localJobId(job),
        providerMode: 'LOCAL',
        deadlineAt: null,
      },
    };
  }
}
