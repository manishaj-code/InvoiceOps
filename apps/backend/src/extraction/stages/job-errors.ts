import { AiServiceError } from '../ai-client';
import {
  JobError,
  NonRetryableJobError,
  RetryableJobError,
} from '../worker/job-types';

/** Carries the service's retry decision into the worker's. */
export function toJobError(error: unknown): unknown {
  if (!(error instanceof AiServiceError)) return error;
  const message = `${error.code}: ${error.message}`;
  const Failure: new (message: string) => JobError = error.retryable
    ? RetryableJobError
    : NonRetryableJobError;
  return new Failure(message);
}
