import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AppException } from '../exceptions/app.exception';

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

const SAFE_KEY = /^[A-Za-z0-9._:-]{8,128}$/;

/** Returns the validated header value, or undefined when it was not sent. */
export function parseIdempotencyKey(
  value: string | undefined,
): string | undefined {
  if (value === undefined) return undefined;
  if (!SAFE_KEY.test(value)) {
    throw new AppException(
      'VALIDATION_FAILED',
      `${IDEMPOTENCY_HEADER} must be 8-128 characters of A-Z a-z 0-9 . _ : -`,
    );
  }
  return value;
}

/**
 * For approve/reject/allocate/confirm-match handlers. The owning service stores
 * the key with the row it creates, so replays are detected across instances.
 */
export const IdempotencyKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined =>
    parseIdempotencyKey(
      context.switchToHttp().getRequest<Request>().header(IDEMPOTENCY_HEADER),
    ),
);
