// Takes one recorded email to its outcome: download and store its files, then hold it for
// a person or create the invoices. Safe to repeat: finished attachments are skipped.
import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EmailAttachment,
  EmailAttachmentStatus,
  EmailMessage,
  EmailMessageStatus,
  InvoiceSource,
  Prisma,
} from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import type { AuditAction } from '../../audit/audit-actions';
import type { Env } from '../../common/config/env';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { InvoiceUploadService } from '../../invoices/upload/invoice-upload.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import {
  emailAttachmentKey,
  StorageService,
} from '../../storage/storage.service';
import { MailProviderError } from '../providers/mail-provider';
import { holdReason, screenContent } from './intake-rules';

export const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 5 * 60_000;
const TRANSACTION = { maxWait: 15_000, timeout: 30_000 };

/** Reads an attachment from the mailbox; absent when there is no open session. */
export type Download = (
  uid: bigint,
  uidValidity: bigint,
  partId: string,
  maxBytes: number,
) => Promise<Buffer | null>;

export interface ImportRun {
  context: RequestContext;
  download?: Download;
  /** Scheduled imports try again; a person's action fails at once. */
  retry: boolean;
}

export type ImportOutcome =
  'IMPORTED' | 'HELD' | 'IGNORED' | 'FAILED' | 'PENDING';

interface StagedFile {
  row: EmailAttachment;
  /** Absent when the file was stored in an earlier run. */
  buffer: Buffer | null;
}

@Injectable()
export class MessageImporter {
  private readonly logger = new Logger(MessageImporter.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly uploads: InvoiceUploadService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** A failing email does not throw: the failure is recorded on it. */
  async run(
    organizationId: string,
    messageId: string,
    run: ImportRun,
  ): Promise<ImportOutcome> {
    try {
      return await this.process(organizationId, messageId, run);
    } catch (error) {
      return this.fail(organizationId, messageId, run, error);
    }
  }

  private async process(
    organizationId: string,
    messageId: string,
    run: ImportRun,
  ): Promise<ImportOutcome> {
    const db = this.tenant.forOrg(organizationId);
    const message = await db.emailMessage.findFirstOrThrow({
      where: { id: messageId },
    });
    const attachments = await db.emailAttachment.findMany({
      where: { emailMessageId: messageId },
      orderBy: { partId: 'asc' },
    });

    const files: StagedFile[] = [];
    let ignored: string | null = null;
    for (const row of attachments) {
      if (row.status === EmailAttachmentStatus.IGNORED) {
        ignored ??= row.reason;
      } else if (row.status === EmailAttachmentStatus.PENDING) {
        const fetched = await this.fetch(message, row, run);
        if (typeof fetched === 'string') ignored ??= fetched;
        else files.push(fetched);
      } else {
        files.push({ row, buffer: null });
      }
    }

    if (files.length === 0) {
      return this.finish(organizationId, messageId, run, {
        status: EmailMessageStatus.IGNORED,
        reason: ignored ?? 'No invoice file attached',
        action: 'email.message_ignored',
      });
    }
    // A released email was decided by a person; the sender list no longer applies.
    if (!message.decidedAt) {
      const mailbox = await db.emailMailbox.findFirst();
      const reason = holdReason(
        message.sender,
        message.dmarcFailed,
        mailbox?.allowedSenders ?? [],
      );
      if (reason) {
        return this.finish(organizationId, messageId, run, {
          status: EmailMessageStatus.HELD,
          reason,
          action: 'email.message_held',
        });
      }
    }
    for (const file of files) {
      if (file.row.status === EmailAttachmentStatus.STORED) {
        await this.createInvoice(organizationId, file, run.context);
      }
    }
    return this.finish(organizationId, messageId, run, {
      status: EmailMessageStatus.IMPORTED,
      reason: null,
      action: 'email.message_imported',
    });
  }

  /** Downloads, checks and stores one file; a string is why it was ignored. */
  private async fetch(
    message: EmailMessage,
    row: EmailAttachment,
    run: ImportRun,
  ): Promise<StagedFile | string> {
    const { organizationId } = message;
    const maxBytes =
      this.config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024;
    // One byte more than allowed, so an oversized file is recognised as such.
    const buffer = await run.download?.(
      message.uid,
      message.uidValidity,
      row.partId,
      maxBytes + 1,
    );
    if (!buffer) {
      throw new MailProviderError('The email is no longer in the mailbox');
    }
    const db = this.tenant.forOrg(organizationId);
    const check = screenContent(row.fileName, row.mimeType, buffer, maxBytes);
    if (!check.ok) {
      await db.emailAttachment.updateMany({
        where: { id: row.id },
        data: { status: EmailAttachmentStatus.IGNORED, reason: check.message },
      });
      return check.message;
    }
    const storageKey = emailAttachmentKey(organizationId, message.id, row.id);
    await this.storage.put(storageKey, buffer, check.mimeType);
    const stored = {
      status: EmailAttachmentStatus.STORED,
      storageKey,
      mimeType: check.mimeType,
      sizeBytes: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex'),
    };
    await db.emailAttachment.updateMany({
      where: { id: row.id },
      data: stored,
    });
    return { row: { ...row, ...stored }, buffer };
  }

  private async createInvoice(
    organizationId: string,
    { row, buffer }: StagedFile,
    context: RequestContext,
  ): Promise<void> {
    const key = row.storageKey as string;
    const content = buffer ?? (await this.read(key));
    await this.uploads.ingest(
      organizationId,
      null,
      { fileName: row.fileName, mimeType: row.mimeType, buffer: content },
      context,
      {
        source: InvoiceSource.EMAIL,
        afterCreate: async (tx, invoiceId) => {
          const claimed = await tx.emailAttachment.updateMany({
            where: { id: row.id, invoiceId: null },
            data: {
              invoiceId,
              status: EmailAttachmentStatus.IMPORTED,
              storageKey: null,
            },
          });
          if (claimed.count === 0) {
            throw new AppException('CONFLICT', 'The file was already imported');
          }
        },
      },
    );
    // The invoice keeps its own copy.
    await this.storage.delete([key]).catch((error: Error) => {
      this.logger.error(`Orphaned object ${key}: ${error.message}`);
    });
  }

  private async read(key: string): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of await this.storage.getStream(key)) {
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks);
  }

  private async fail(
    organizationId: string,
    messageId: string,
    run: ImportRun,
    error: unknown,
  ): Promise<ImportOutcome> {
    this.logger.error(
      `Email ${messageId} (request ${run.context.requestId}): ${(error as Error).message}`,
    );
    const safe =
      error instanceof AppException || error instanceof MailProviderError;
    const reason = safe ? error.message : 'The files could not be imported';
    const messages = this.tenant.forOrg(organizationId).emailMessage;
    const message = await messages.findFirstOrThrow({
      where: { id: messageId },
    });
    const attempts = message.attempts + 1;
    if (run.retry && attempts < MAX_ATTEMPTS) {
      await messages.updateMany({
        where: { id: messageId, status: EmailMessageStatus.PENDING },
        data: {
          attempts,
          reason,
          nextRetryAt: new Date(Date.now() + attempts * RETRY_DELAY_MS),
        },
      });
      return 'PENDING';
    }
    return this.finish(organizationId, messageId, run, {
      status: EmailMessageStatus.FAILED,
      reason,
      action: 'email.message_failed',
      data: { attempts },
    });
  }

  /** Sets the outcome of an email still being processed, with its audit row. */
  private async finish(
    organizationId: string,
    messageId: string,
    run: ImportRun,
    outcome: {
      status: Exclude<ImportOutcome, 'PENDING'>;
      reason: string | null;
      action: AuditAction;
      data?: Prisma.EmailMessageUpdateManyMutationInput;
    },
  ): Promise<ImportOutcome> {
    const { status, reason, action, data } = outcome;
    await this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      const written = await tx.emailMessage.updateMany({
        where: { id: messageId, status: EmailMessageStatus.PENDING },
        data: { ...data, status, reason, nextRetryAt: null },
      });
      if (written.count === 0) return;
      await this.audit.log(
        {
          organizationId,
          actorId: null,
          action,
          entityType: 'EmailMessage',
          entityId: messageId,
          after: { status, reason },
          correlationId: run.context.requestId,
          ip: run.context.ip,
        },
        tx,
      );
    }, TRANSACTION);
    return status;
  }
}
