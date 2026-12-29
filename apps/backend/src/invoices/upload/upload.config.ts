import { ConfigService } from '@nestjs/config';
import type { MulterModuleOptions } from '@nestjs/platform-express';
import type { Env } from '../../common/config/env';
import { boundedMemoryStorage } from './bounded-memory.storage';

export const UPLOAD_FIELD = 'files[]';
export const MAX_FILES_PER_UPLOAD = 20;

// Per signed-in user (the token), not per IP address (docs/20).
export const UPLOAD_RATE_LIMIT = {
  ttl: 60_000,
  limit: 20,
  getTracker: (req: Record<string, unknown>) => {
    const { headers, ip } = req as {
      headers: { authorization?: string };
      ip?: string;
    };
    return headers.authorization ?? ip ?? 'anonymous';
  },
};

/** Beyond this multiple of the limit the whole request is aborted (413). */
const HARD_LIMIT_FACTOR = 5;

/** What a client may send, so it can refuse a file before uploading it. */
export function uploadLimits(config: ConfigService<Env, true>) {
  return {
    maxUploadMb: config.get('MAX_UPLOAD_MB', { infer: true }),
    maxFiles: MAX_FILES_PER_UPLOAD,
  };
}

export function uploadOptions(
  config: ConfigService<Env, true>,
): MulterModuleOptions {
  const maxBytes = config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024;
  const options = {
    storage: boundedMemoryStorage(maxBytes),
    limits: {
      files: MAX_FILES_PER_UPLOAD,
      fileSize: maxBytes * HARD_LIMIT_FACTOR,
      fields: 0,
    },
    // Browsers send UTF-8 file names; busboy would otherwise assume latin1.
    defParamCharset: 'utf8',
  };
  return options;
}
