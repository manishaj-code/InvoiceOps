import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppException } from '../exceptions/app.exception';
import { ErrorCode } from '../exceptions/error-codes';
import { logger, scrubText } from '../logger/logger';
import type { RequestWithId } from '../middleware/request-id.middleware';

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId: string;
  };
}

const CODE_BY_STATUS: Record<number, ErrorCode> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'RATE_LIMITED',
};

interface Resolved {
  status: number;
  code: ErrorCode;
  message: string;
  details?: unknown;
}

function resolve(exception: unknown): Resolved {
  if (exception instanceof AppException) {
    return {
      status: exception.getStatus(),
      code: exception.code,
      message: exception.message,
      details: exception.details,
    };
  }
  // Nest HttpExceptions, plus body-parser errors that carry a numeric `status`.
  const status =
    exception instanceof HttpException
      ? exception.getStatus()
      : (exception as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return {
      status,
      code: CODE_BY_STATUS[status] ?? 'VALIDATION_FAILED',
      message: (exception as Error).message,
    };
  }
  // Never leak internal details for unexpected failures.
  return {
    status: typeof status === 'number' && status >= 500 ? status : 500,
    code: 'PROCESSING_FAILED',
    message: 'An unexpected error occurred',
  };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const { requestId } = http.getRequest<RequestWithId>();
    const { status, code, message, details } = resolve(exception);

    if (status >= 500) {
      const error =
        exception instanceof Error ? exception : new Error(String(exception));
      logger.error(
        { requestId, code, stack: scrubText(error.stack ?? '') },
        scrubText(error.message),
      );
    }

    const body: ErrorBody = {
      error: { code, message, details, requestId },
    };
    http.getResponse<Response>().status(status).json(body);
  }
}
