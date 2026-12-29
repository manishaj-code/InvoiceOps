import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../logger/logger';

export type RequestWithId = Request & { requestId: string };

export const REQUEST_ID_HEADER = 'X-Request-Id';

// Restrict client-supplied IDs so they cannot inject content into logs.
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/** Assigns/echoes X-Request-Id and writes one access-log line per request. */
export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const requestId =
    incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  (req as RequestWithId).requestId = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);

  const startedAt = Date.now();
  // Query strings are omitted on purpose: they may carry search terms or PII.
  const path = req.originalUrl.split('?')[0];
  res.on('finish', () => {
    logger.info(
      {
        requestId,
        method: req.method,
        path,
        status: res.statusCode,
        ms: Date.now() - startedAt,
      },
      'request',
    );
  });
  next();
}
