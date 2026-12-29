/** How a failed sign-in or sign-up is shown: the words, and whether Retry makes sense. */
import { ApiError } from '@/services/api';

export interface AuthFailure {
  message: string;
  /** True when the request never reached the API, so sending it again is reasonable. */
  retryable: boolean;
}

export const RATE_LIMITED_MESSAGE = 'Too many attempts. Please wait a few minutes before trying again.';

export function describeAuthFailure(error: unknown, fallback: string): AuthFailure {
  if (error instanceof ApiError) {
    if (error.code === 'RATE_LIMITED') return { message: RATE_LIMITED_MESSAGE, retryable: false };
    return { message: error.message, retryable: error.code === 'NETWORK_ERROR' };
  }
  return { message: error instanceof Error ? error.message : fallback, retryable: false };
}

/** Sign-up refuses an address that already has an account with this code. */
export const isEmailInUse = (error: unknown): boolean =>
  error instanceof ApiError && error.code === 'CONFLICT';
