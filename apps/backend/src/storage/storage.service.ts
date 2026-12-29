import type { Readable } from 'node:stream';

/** Signed URLs are only ever short-lived (docs/20). */
export const MAX_SIGNED_URL_SECONDS = 60;

export type BucketStatus =
  'ok' | 'public' | 'missing' | 'unconfigured' | 'unknown';

/** Object storage for original documents. Server-side credentials only. */
export abstract class StorageService {
  abstract put(key: string, body: Buffer, contentType: string): Promise<void>;
  abstract getStream(key: string): Promise<Readable>;
  abstract signedUrl(key: string, ttlSeconds: number): Promise<string>;
  abstract delete(keys: string[]): Promise<void>;
  /** Result of the boot-time check: the bucket must exist and be private. */
  abstract bucketStatus(): BucketStatus;
}

/** Server-generated only: no part of the key comes from the uploader. */
export function invoiceDocumentKey(
  organizationId: string,
  invoiceId: string,
  sha256: string,
): string {
  return `org/${organizationId}/invoices/${invoiceId}/${sha256}`;
}

/** An emailed file that has no invoice yet (held or waiting to be imported). */
export function emailAttachmentKey(
  organizationId: string,
  emailMessageId: string,
  attachmentId: string,
): string {
  return `org/${organizationId}/email/${emailMessageId}/${attachmentId}`;
}
