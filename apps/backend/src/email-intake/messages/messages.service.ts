// What a person does with recorded emails: list, release a held one, reject, retry.
// Stored files are used where they exist, so this works while intake is off.
import { Inject, Injectable } from '@nestjs/common';
import {
  EmailAttachmentStatus,
  EmailMessageStatus,
  Prisma,
} from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import type { AuditAction } from '../../audit/audit-actions';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import { skipTake } from '../../common/http/pagination';
import type { RequestContext } from '../../common/http/request-context';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { LEASE_MS, sessionDownload } from '../intake/mailbox-check.service';
import { MessageImporter } from '../intake/message-import.service';
import { MAIL_PROVIDER, MailProviderError } from '../providers/mail-provider';
import type { MailProvider } from '../providers/mail-provider';
import { EmailSettingsService } from '../settings/email-settings.service';
import type { ListEmailMessagesDto } from './messages.dto';

const INCLUDE = {
  attachments: { orderBy: { partId: 'asc' } },
} satisfies Prisma.EmailMessageInclude;

type Row = Prisma.EmailMessageGetPayload<{ include: typeof INCLUDE }>;

/** No storage key, hash or mailbox numbering leaves the server. */
function messageView(row: Row) {
  return {
    id: row.id,
    sender: row.sender,
    subject: row.subject,
    receivedAt: row.receivedAt.toISOString(),
    status: row.status,
    reason: row.reason,
    attempts: row.attempts,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    attachments: row.attachments.map((file) => ({
      id: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      status: file.status,
      reason: file.reason,
      invoiceId: file.invoiceId,
    })),
  };
}

const conflict = (message: string) => new AppException('CONFLICT', message);

@Injectable()
export class EmailMessagesService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
    private readonly settings: EmailSettingsService,
    private readonly importer: MessageImporter,
    @Inject(MAIL_PROVIDER) private readonly provider: MailProvider,
  ) {}

  async list(organizationId: string, query: ListEmailMessagesDto) {
    const messages = this.tenant.forOrg(organizationId).emailMessage;
    const where = { status: query.status };
    const [rows, total] = await Promise.all([
      messages.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
        ...skipTake(query),
      }),
      messages.count({ where }),
    ]);
    return { items: rows.map(messageView), total };
  }

  /** Imports a held email. Repeating it after the import changes nothing. */
  async release(user: AuthUser, id: string, context: RequestContext) {
    const { organizationId } = user;
    const message = await this.require(organizationId, id);
    if (message.status === EmailMessageStatus.IMPORTED && message.decidedAt) {
      return messageView(message);
    }
    if (message.status !== EmailMessageStatus.HELD) {
      throw conflict('Only a held email can be released');
    }
    await this.decide(user, context, message, 'email.message_released', {
      status: EmailMessageStatus.PENDING,
      reason: null,
      nextRetryAt: null,
      attempts: 0,
      decidedById: user.userId,
      decidedAt: new Date(),
    });
    await this.importer.run(organizationId, id, { context, retry: false });
    return messageView(await this.require(organizationId, id));
  }

  /** Nothing is imported from a rejected email. Its stored files are kept. */
  async reject(user: AuthUser, id: string, context: RequestContext) {
    const message = await this.require(user.organizationId, id);
    if (message.status === EmailMessageStatus.REJECTED) {
      return messageView(message);
    }
    const open: EmailMessageStatus[] = [
      EmailMessageStatus.HELD,
      EmailMessageStatus.FAILED,
    ];
    if (!open.includes(message.status)) {
      throw conflict('Only a held or failed email can be rejected');
    }
    await this.decide(user, context, message, 'email.message_rejected', {
      status: EmailMessageStatus.REJECTED,
      decidedById: user.userId,
      decidedAt: new Date(),
    });
    return messageView(await this.require(user.organizationId, id));
  }

  async retry(user: AuthUser, id: string, context: RequestContext) {
    const { organizationId } = user;
    const message = await this.require(organizationId, id);
    const interrupted =
      message.status === EmailMessageStatus.PENDING &&
      message.updatedAt.getTime() < Date.now() - LEASE_MS;
    if (message.status === EmailMessageStatus.PENDING && !interrupted) {
      throw conflict(
        'This email is still being imported. Try again in a few minutes',
      );
    }
    if (message.status !== EmailMessageStatus.FAILED && !interrupted) {
      throw conflict('Only a failed email can be retried');
    }
    const needsMailbox = message.attachments.some(
      (file) => file.status === EmailAttachmentStatus.PENDING,
    );
    const mailbox = needsMailbox
      ? await this.settings.find(organizationId)
      : null;
    if (needsMailbox && !(mailbox?.enabled && mailbox.testedAt)) {
      throw conflict(
        'The files of this email were not downloaded. Turn email intake on to retry',
      );
    }
    // Read before the claim, so an unreadable password leaves the email as it was.
    const password = mailbox ? this.settings.password(mailbox) : '';
    await this.decide(user, context, message, 'email.message_retried', {
      status: EmailMessageStatus.PENDING,
      reason: null,
      nextRetryAt: null,
      attempts: 0,
    });

    const run = { context, retry: false };
    if (!mailbox) {
      await this.importer.run(organizationId, id, run);
    } else {
      try {
        await this.provider.open(
          {
            host: mailbox.host,
            port: mailbox.port,
            security: mailbox.security,
            emailAddress: mailbox.emailAddress,
            password,
            folder: mailbox.folder,
          },
          (session) =>
            this.importer.run(organizationId, id, {
              ...run,
              download: sessionDownload(session),
            }),
        );
      } catch (error) {
        if (!(error instanceof MailProviderError)) throw error;
        // Through the importer, so the failure is recorded and audited like any other.
        await this.importer.run(organizationId, id, {
          ...run,
          download: () => Promise.reject(error),
        });
      }
    }
    return messageView(await this.require(organizationId, id));
  }

  private async require(organizationId: string, id: string): Promise<Row> {
    const row = await this.tenant
      .forOrg(organizationId)
      .emailMessage.findFirst({ where: { id }, include: INCLUDE });
    if (!row) throw new AppException('NOT_FOUND', 'Email not found');
    return row;
  }

  /** Applies a person's decision only if nobody else acted in the meantime. */
  private async decide(
    user: AuthUser,
    context: RequestContext,
    message: Row,
    action: AuditAction,
    data: Prisma.EmailMessageUncheckedUpdateManyInput,
  ): Promise<void> {
    await this.tenant.forOrg(user.organizationId).$transaction(async (tx) => {
      const written = await tx.emailMessage.updateMany({
        where: {
          id: message.id,
          status: message.status,
          updatedAt: message.updatedAt,
        },
        data,
      });
      if (written.count === 0) {
        throw conflict(
          'This email changed in the meantime. Reload and try again',
        );
      }
      await this.audit.log(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action,
          entityType: 'EmailMessage',
          entityId: message.id,
          before: { status: message.status },
          after: { status: data.status as string },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    });
  }
}
