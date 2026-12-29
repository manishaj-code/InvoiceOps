// Writes down an email the first time it is seen: the message and its attachments, in one
// transaction. Nothing is downloaded here.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailAttachmentStatus, Prisma } from '@prisma/client';
import type { Env } from '../../common/config/env';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import type { MailMessage } from '../providers/mail-provider';
import { messageKey, screenParts } from './intake-rules';

@Injectable()
export class MessageRecorder {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** The new record's id, or null when this email is already known. */
  async record(
    organizationId: string,
    uidValidity: bigint,
    message: MailMessage,
  ): Promise<string | null> {
    const key = messageKey(message);
    const maxBytes =
      this.config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024;
    try {
      return await this.tenant
        .forOrg(organizationId)
        .$transaction(async (tx) => {
          const known = await tx.emailMessage.findFirst({
            where: { messageKey: key },
            select: { id: true },
          });
          if (known) return null;
          const { id } = await tx.emailMessage.create({
            data: {
              organizationId,
              messageKey: key,
              messageId: message.messageId,
              uid: message.uid,
              uidValidity,
              sender: message.sender,
              subject: message.subject,
              receivedAt: message.receivedAt,
              dmarcFailed: message.dmarcFailed,
              // Due at once: a crash before the import is picked up by the next check.
              nextRetryAt: new Date(),
            },
          });
          await tx.emailAttachment.createMany({
            data: screenParts(message.parts, maxBytes).map((part) => ({
              organizationId,
              emailMessageId: id,
              partId: part.partId,
              fileName: part.fileName,
              mimeType: part.mimeType,
              sizeBytes: part.sizeBytes,
              status: part.ignored
                ? EmailAttachmentStatus.IGNORED
                : EmailAttachmentStatus.PENDING,
              reason: part.ignored,
            })),
          });
          return id;
        });
    } catch (error) {
      // Another check recorded it between the lookup and the insert.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return null;
      }
      throw error;
    }
  }
}
