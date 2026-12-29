import { createHash, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvoiceSource, ProcessingStatus } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import type { AuthUser } from '../../common/auth/auth-user';
import type { Env } from '../../common/config/env';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { ExactDocumentService } from '../../duplicates/exact-document.service';
import { extractionJobData } from '../../extraction/job-factory';
import { OrgTransaction, TenantPrisma } from '../../prisma/tenant-prisma';
import {
  invoiceDocumentKey,
  StorageService,
} from '../../storage/storage.service';
import { checkUpload, UploadCandidate } from './file-validation';
import type { UploadResult } from './upload-result';

// Several round trips to a remote database; Prisma's 5 s default is too tight.
const TRANSACTION = { maxWait: 15_000, timeout: 30_000 };

/** A file that has already passed `checkUpload`. */
export interface AcceptedFile {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

export interface IngestOptions {
  source?: InvoiceSource;
  /** Runs in the transaction that creates the invoice; throwing undoes both. */
  afterCreate?: (tx: OrgTransaction, invoiceId: string) => Promise<void>;
}

@Injectable()
export class InvoiceUploadService {
  private readonly logger = new Logger(InvoiceUploadService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly duplicates: ExactDocumentService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Each file succeeds or fails on its own; one bad file never blocks others. */
  async upload(
    user: AuthUser,
    files: UploadCandidate[],
    context: RequestContext,
  ): Promise<UploadResult[]> {
    if (files.length === 0) {
      throw new AppException('VALIDATION_FAILED', 'Choose at least one file');
    }
    const maxBytes =
      this.config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024;

    const results: UploadResult[] = [];
    // Sequential, so identical files in one request are detected as duplicates.
    for (const file of files) {
      const check = checkUpload(file, maxBytes);
      if (!check.ok) {
        const { fileName, code, message } = check;
        results.push(rejected(fileName, code, message));
        continue;
      }
      const accepted = { ...check, buffer: file.buffer };
      results.push(await this.tryStore(user, accepted, context));
    }
    return results;
  }

  private async tryStore(
    user: AuthUser,
    file: AcceptedFile,
    context: RequestContext,
  ): Promise<UploadResult> {
    try {
      const { organizationId, userId } = user;
      return await this.ingest(organizationId, userId, file, context);
    } catch (error) {
      const known = error instanceof AppException;
      this.logger.error(
        `Upload failed (request ${context.requestId}): ${(error as Error).message}`,
      );
      return rejected(
        file.fileName,
        known ? error.code : 'PROCESSING_FAILED',
        known ? error.message : 'The file could not be stored',
      );
    }
  }

  /**
   * Stores one checked file and queues it for processing: the only way an invoice
   * is created from a document. `actorId` is null when no person did it.
   */
  async ingest(
    organizationId: string,
    actorId: string | null,
    file: AcceptedFile,
    context: RequestContext,
    options: IngestOptions = {},
  ): Promise<UploadResult> {
    const invoiceId = randomUUID();
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const storageKey = invoiceDocumentKey(organizationId, invoiceId, sha256);
    const maxAttempts = this.config.get('JOB_MAX_ATTEMPTS', { infer: true });

    await this.storage.put(storageKey, file.buffer, file.mimeType);
    try {
      const matches = await this.tenant
        .forOrg(organizationId)
        .$transaction(async (tx) => {
          await tx.invoice.create({
            data: {
              id: invoiceId,
              organizationId,
              processingStatus: ProcessingStatus.QUEUED,
              source: options.source,
            },
          });
          await options.afterCreate?.(tx, invoiceId);
          await tx.invoiceDocument.create({
            data: {
              organizationId,
              invoiceId,
              storageKey,
              sha256,
              fileName: file.fileName,
              mimeType: file.mimeType,
              sizeBytes: file.buffer.length,
            },
          });
          const job = await tx.processingJob.create({
            data: extractionJobData({
              organizationId,
              invoiceId,
              attempt: 1,
              maxAttempts,
            }),
          });
          const found = await this.duplicates.flag(
            tx,
            organizationId,
            invoiceId,
            sha256,
          );

          const base = {
            organizationId,
            actorId,
            entityType: 'Invoice',
            entityId: invoiceId,
            correlationId: context.requestId,
            ip: context.ip,
          };
          await this.audit.log(
            {
              ...base,
              action: 'invoice.upload',
              after: {
                fileName: file.fileName,
                mimeType: file.mimeType,
                sizeBytes: file.buffer.length,
                sha256,
              },
            },
            tx,
          );
          await this.audit.log(
            {
              ...base,
              action: 'invoice.process_queued',
              after: { jobId: job.id, attempt: job.attempt },
            },
            tx,
          );
          if (found.length > 0) {
            await this.audit.log(
              {
                ...base,
                action: 'duplicate.detected',
                after: {
                  kind: 'EXACT_DOCUMENT',
                  matchedInvoiceIds: found.map((m) => m.matchedInvoiceId),
                },
              },
              tx,
            );
          }
          return found;
        }, TRANSACTION);

      return {
        fileName: file.fileName,
        status: 'STORED',
        invoiceId,
        warnings: matches.map((match) => ({
          code: 'DUPLICATE_UPLOAD',
          message: `Identical to an already uploaded file (${match.fileName})`,
          matchedInvoiceId: match.matchedInvoiceId,
        })),
      };
    } catch (error) {
      // No database row refers to the object, so it must not stay behind.
      await this.storage.delete([storageKey]).catch((cleanup: Error) => {
        this.logger.error(`Orphaned object ${storageKey}: ${cleanup.message}`);
      });
      throw error;
    }
  }
}

function rejected(
  fileName: string,
  code: string,
  message: string,
): UploadResult {
  return {
    fileName,
    status: 'REJECTED',
    invoiceId: null,
    warnings: [],
    error: { code, message },
  };
}
