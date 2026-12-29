// Saving, reading and removing an organisation's mailbox. Nothing here connects to it.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmailMailbox } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import type { AuthUser } from '../../common/auth/auth-user';
import type { Env } from '../../common/config/env';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { decryptSecret, encryptSecret } from '../secret-box';
import type { SaveEmailSettingsDto } from './email-settings.dto';
import {
  auditSnapshot,
  emailSettingsView,
  EmailSettingsView,
} from './email-settings.view';

/** A change to any of these voids the connection test and turns intake off. */
const CONNECTION_FIELDS = [
  'host',
  'port',
  'security',
  'emailAddress',
  'folder',
] as const;
/** A change to any of these needs the password again (never send it elsewhere). */
const SERVER_FIELDS = ['host', 'port', 'security', 'emailAddress'] as const;

const UNTESTED = {
  enabled: false,
  enabledAt: null,
  testedAt: null,
  lastCheckAt: null,
  lastSuccessAt: null,
  lastError: null,
  uidValidity: null,
  lastUid: null,
} as const;

@Injectable()
export class EmailSettingsService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async get(organizationId: string): Promise<EmailSettingsView> {
    return this.view(await this.find(organizationId));
  }

  view(mailbox: EmailMailbox | null): EmailSettingsView {
    return emailSettingsView(mailbox, this.key() !== null);
  }

  find(organizationId: string): Promise<EmailMailbox | null> {
    return this.tenant.forOrg(organizationId).emailMailbox.findFirst();
  }

  /** The mailbox must exist. */
  async require(organizationId: string): Promise<EmailMailbox> {
    const mailbox = await this.find(organizationId);
    if (!mailbox) {
      throw new AppException('CONFLICT', 'Save the mail settings first');
    }
    return mailbox;
  }

  password(mailbox: EmailMailbox): string {
    const key = this.requireKey();
    try {
      return decryptSecret(
        mailbox.passwordEncrypted,
        key,
        mailbox.organizationId,
      );
    } catch {
      throw new AppException(
        'CONFLICT',
        'The stored password can no longer be read. Enter it again and save',
      );
    }
  }

  async save(
    user: AuthUser,
    dto: SaveEmailSettingsDto,
    context: RequestContext,
  ): Promise<EmailSettingsView> {
    const key = this.requireKey();
    const { organizationId } = user;
    const { password, ...values } = dto;

    const saved = await this.tenant
      .forOrg(organizationId)
      .$transaction(async (tx) => {
        const before = await tx.emailMailbox.findFirst();
        const changed = (
          fields: readonly (typeof CONNECTION_FIELDS)[number][],
        ) => !before || fields.some((field) => before[field] !== values[field]);
        if (password === undefined && changed(SERVER_FIELDS)) {
          throw new AppException(
            'VALIDATION_FAILED',
            'Enter the password: it is required for a new server or address',
          );
        }
        const reset = password !== undefined || changed(CONNECTION_FIELDS);
        const secret =
          password === undefined
            ? {}
            : {
                passwordEncrypted: encryptSecret(password, key, organizationId),
              };

        const mailbox = before
          ? await tx.emailMailbox.update({
              where: { id: before.id },
              data: {
                ...values,
                ...secret,
                ...(reset
                  ? { ...UNTESTED, configVersion: { increment: 1 } }
                  : {}),
              },
            })
          : await tx.emailMailbox.create({
              data: {
                organizationId,
                ...values,
                passwordEncrypted: encryptSecret(
                  password as string,
                  key,
                  organizationId,
                ),
              },
            });

        await this.audit.log(
          {
            organizationId,
            actorId: user.userId,
            action: 'email.settings_saved',
            entityType: 'EmailMailbox',
            entityId: mailbox.id,
            before: before ? auditSnapshot(before) : undefined,
            after: {
              ...auditSnapshot(mailbox),
              passwordChanged: password !== undefined,
            },
            correlationId: context.requestId,
            ip: context.ip,
          },
          tx,
        );
        return mailbox;
      });
    return this.view(saved);
  }

  /** Removes the connection and its password. Repeating it changes nothing. */
  async disconnect(
    user: AuthUser,
    context: RequestContext,
  ): Promise<EmailSettingsView> {
    const { organizationId } = user;
    await this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      const before = await tx.emailMailbox.findFirst();
      if (!before) return;
      await tx.emailMailbox.deleteMany({ where: { id: before.id } });
      await this.audit.log(
        {
          organizationId,
          actorId: user.userId,
          action: 'email.disconnected',
          entityType: 'EmailMailbox',
          entityId: before.id,
          before: auditSnapshot(before),
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    });
    return this.view(null);
  }

  private key(): Buffer | null {
    const value = this.config.get('EMAIL_INTAKE_ENCRYPTION_KEY', {
      infer: true,
    });
    return value ? Buffer.from(value, 'base64') : null;
  }

  private requireKey(): Buffer {
    const key = this.key();
    if (!key) {
      throw new AppException(
        'CONFLICT',
        'Email intake is not configured on this server (no encryption key)',
      );
    }
    return key;
  }
}
