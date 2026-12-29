import { ConfigService } from '@nestjs/config';
import type { MulterModuleOptions } from '@nestjs/platform-express';
import type { Env } from '../common/config/env';
import { boundedMemoryStorage } from '../invoices/upload/bounded-memory.storage';
import { uploadOptions } from '../invoices/upload/upload.config';
import { MAX_CSV_BYTES } from '../reconciliation/csv/csv-file';

export const INVOICE_FIELD = 'files[]';
export const STATEMENT_FIELD = 'statement';

/**
 * The most invoices any configuration may allow; ASSISTANT_MAX_INVOICES (env, at most this)
 * is the limit in force. Static, because decorators cannot read configuration.
 */
export const ASSISTANT_HARD_MAX_INVOICES = 50;

/** A question is short text; this keeps a request small and bounds what a model is sent. */
export const CHAT_MESSAGE_MAX_CHARS = 500;
/** Recent turns the browser sends back so follow-up questions can be understood. */
export const CHAT_HISTORY_TURNS = 6;

/** The invoice limits plus one more file: the statement. */
export function assistantUploadOptions(
  config: ConfigService<Env, true>,
): MulterModuleOptions {
  const base = uploadOptions(config);
  const invoiceBytes =
    config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024;
  return {
    ...base,
    // Each service still checks its own limit against the real size, and the run
    // checks the invoice count against ASSISTANT_MAX_INVOICES with a clear message.
    storage: boundedMemoryStorage(Math.max(invoiceBytes, MAX_CSV_BYTES)),
    limits: { ...base.limits, files: ASSISTANT_HARD_MAX_INVOICES + 1 },
  };
}

/** What a client may send, so the screen can refuse a file before uploading it. */
export function assistantLimits(config: ConfigService<Env, true>) {
  return {
    maxInvoices: config.get('ASSISTANT_MAX_INVOICES', { infer: true }),
    /** All uploads of one chat together: what the results can be read for. */
    maxChatInvoices: ASSISTANT_HARD_MAX_INVOICES,
    maxInvoiceMb: config.get('MAX_UPLOAD_MB', { infer: true }),
    maxStatementMb: MAX_CSV_BYTES / (1024 * 1024),
  };
}
