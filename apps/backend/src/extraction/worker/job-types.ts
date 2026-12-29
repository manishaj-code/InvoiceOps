import type { JobStage, ProcessingJob, ProviderMode } from '@prisma/client';

/** Job columns a handler sets, written together with its outcome. */
export interface JobPatch {
  providerJobId?: string;
  providerMode?: ProviderMode;
  deadlineAt?: Date | null;
}

export type StageOutcome =
  /** Move on to another stage and run it as soon as possible. */
  | { type: 'next'; stage: JobStage; patch?: JobPatch }
  /** Not an error: run the same stage again later (e.g. provider polling). */
  | { type: 'wait'; delayMs: number; reason?: string }
  /** The job is complete. */
  | { type: 'done' };

export interface StageHandler {
  /** Whether running this stage means the invoice is now being processed. */
  readonly startsProcessing: boolean;
  run(job: ProcessingJob): Promise<StageOutcome>;
}

/**
 * An expected failure whose message users may see. Any other error is logged in
 * full but reported only as a generic failure.
 */
export class JobError extends Error {}

/** Another try may succeed. */
export class RetryableJobError extends JobError {}

/** Failure that another try cannot fix; the job fails immediately. */
export class NonRetryableJobError extends JobError {}
