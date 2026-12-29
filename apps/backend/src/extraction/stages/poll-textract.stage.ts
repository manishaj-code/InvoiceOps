// POLL_TEXTRACT: wait for the provider, bounded by the job's deadline, then
// store the complete result.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProcessingJob } from '@prisma/client';
import type { Env } from '../../common/config/env';
import { AiClient } from '../ai-client';
import { ExtractionStore } from '../extraction-store.service';
import { pollDelayMs } from '../worker/backoff';
import {
  NonRetryableJobError,
  StageHandler,
  StageOutcome,
} from '../worker/job-types';
import { toJobError } from './job-errors';

@Injectable()
export class PollTextractStage implements StageHandler {
  readonly startsProcessing = true;

  constructor(
    private readonly ai: AiClient,
    private readonly store: ExtractionStore,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async run(job: ProcessingJob): Promise<StageOutcome> {
    if (!job.providerJobId) {
      throw new NonRetryableJobError('The provider job id is missing');
    }
    const result = await this.ai
      .getExpenseJob(job.providerJobId)
      .catch((error: unknown) => {
        throw toJobError(error);
      });

    if (result.status === 'IN_PROGRESS') {
      return { type: 'wait', delayMs: pollDelayMs(this.elapsedMs(job)) };
    }
    if (result.status === 'FAILED' || !result.mapped) {
      throw new NonRetryableJobError(
        'The document could not be analysed by Textract',
      );
    }
    await this.store.saveResult(job, result.mapped, result.complete);
    return { type: 'next', stage: 'NORMALIZE', patch: { deadlineAt: null } };
  }

  /** Time spent polling so far, derived from the deadline set at the start. */
  private elapsedMs(job: ProcessingJob): number {
    if (!job.deadlineAt) return 0;
    const maxWait = this.config.get('TEXTRACT_MAX_WAIT_SECONDS', {
      infer: true,
    });
    return maxWait * 1000 - (job.deadlineAt.getTime() - Date.now());
  }
}
