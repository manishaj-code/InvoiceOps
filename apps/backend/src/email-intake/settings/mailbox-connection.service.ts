// The connection test and the intake switch. Intake runs only when the test has passed
// and the switch is on; turning it on records where the mailbox stands, so nothing that
// arrived before (or while it was off) is ever imported.
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { EmailMailbox, Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import type { AuditAction } from '../../audit/audit-actions';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { MAIL_PROVIDER, MailProviderError } from '../providers/mail-provider';
import type { MailFolderState, MailProvider } from '../providers/mail-provider';
import { EmailSettingsService } from './email-settings.service';
import type { EmailSettingsView } from './email-settings.view';

type Probe =
  { ok: true; state: MailFolderState } | { ok: false; reason: string };

interface Change {
  mailbox: EmailMailbox;
  data: Prisma.EmailMailboxUncheckedUpdateManyInput;
  action: AuditAction;
  after: Prisma.InputJsonObject;
}

@Injectable()
export class MailboxConnectionService {
  private readonly logger = new Logger(MailboxConnectionService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
    private readonly settings: EmailSettingsService,
    @Inject(MAIL_PROVIDER) private readonly provider: MailProvider,
  ) {}

  /** A failed test is a result, not a request error: the status carries the reason. */
  async test(
    user: AuthUser,
    context: RequestContext,
  ): Promise<EmailSettingsView> {
    const mailbox = await this.settings.require(user.organizationId);
    const probe = await this.probe(mailbox);
    await this.recordTest(user, context, mailbox, probe);
    return this.settings.get(user.organizationId);
  }

  async setEnabled(
    user: AuthUser,
    enabled: boolean,
    context: RequestContext,
  ): Promise<EmailSettingsView> {
    if (enabled) await this.enable(user, context);
    else await this.disable(user, context);
    return this.settings.get(user.organizationId);
  }

  /** Audited request for a check; only a mailbox that is on can be checked. */
  async requestCheck(user: AuthUser, context: RequestContext): Promise<void> {
    const mailbox = await this.settings.require(user.organizationId);
    if (!mailbox.enabled || !mailbox.testedAt) {
      throw new AppException('CONFLICT', 'Turn email intake on first');
    }
    await this.audit.log({
      ...this.entry(user, context, mailbox.id),
      action: 'email.check_requested',
    });
  }

  private async enable(user: AuthUser, context: RequestContext) {
    const mailbox = await this.settings.require(user.organizationId);
    if (!mailbox.testedAt) {
      throw new AppException('CONFLICT', 'Run the connection test first');
    }
    // Already on: moving the checkpoint again would skip mail that is waiting.
    if (mailbox.enabled) return;

    const probe = await this.probe(mailbox);
    if (!probe.ok) {
      await this.recordTest(user, context, mailbox, probe);
      throw new AppException('CONFLICT', probe.reason);
    }
    const now = new Date();
    await this.apply(user, context, {
      mailbox,
      data: {
        enabled: true,
        enabledAt: now,
        uidValidity: probe.state.uidValidity,
        lastUid: probe.state.uidNext - 1n,
        lastCheckAt: now,
        lastSuccessAt: now,
        lastError: null,
      },
      action: 'email.intake_enabled',
      after: { enabled: true },
    });
  }

  /** Needs no connection. The version bump cancels an enable that is still testing. */
  private async disable(user: AuthUser, context: RequestContext) {
    const { organizationId } = user;
    await this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      const mailbox = await tx.emailMailbox.findFirst();
      if (!mailbox) return;
      await tx.emailMailbox.updateMany({
        where: { id: mailbox.id },
        data: {
          enabled: false,
          enabledAt: null,
          configVersion: { increment: 1 },
        },
      });
      if (!mailbox.enabled) return;
      await this.audit.log(
        {
          ...this.entry(user, context, mailbox.id),
          action: 'email.intake_disabled',
          before: { enabled: true },
          after: { enabled: false },
        },
        tx,
      );
    });
  }

  private async probe(mailbox: EmailMailbox): Promise<Probe> {
    const password = this.settings.password(mailbox);
    try {
      const state = await this.provider.inspect({
        host: mailbox.host,
        port: mailbox.port,
        security: mailbox.security,
        emailAddress: mailbox.emailAddress,
        password,
        folder: mailbox.folder,
      });
      return { ok: true, state };
    } catch (error) {
      if (error instanceof MailProviderError) {
        return { ok: false, reason: error.message };
      }
      // Unknown errors may quote the server, so only their type is logged.
      this.logger.error(
        `Mailbox ${mailbox.id}: unexpected ${(error as Error).name}`,
      );
      return { ok: false, reason: 'The connection to the mail server failed' };
    }
  }

  private recordTest(
    user: AuthUser,
    context: RequestContext,
    mailbox: EmailMailbox,
    probe: Probe,
  ) {
    const now = new Date();
    return this.apply(user, context, {
      mailbox,
      data: probe.ok
        ? {
            testedAt: now,
            lastCheckAt: now,
            lastSuccessAt: now,
            lastError: null,
          }
        : { lastCheckAt: now, lastError: probe.reason },
      action: 'email.connection_tested',
      after: probe.ok ? { ok: true } : { ok: false, reason: probe.reason },
    });
  }

  /** Writes only if nothing changed while the server was being contacted. */
  private async apply(
    user: AuthUser,
    context: RequestContext,
    { mailbox, data, action, after }: Change,
  ): Promise<void> {
    await this.tenant.forOrg(user.organizationId).$transaction(async (tx) => {
      const written = await tx.emailMailbox.updateMany({
        where: { id: mailbox.id, configVersion: mailbox.configVersion },
        data,
      });
      if (written.count === 0) {
        throw new AppException(
          'CONFLICT',
          'The mail settings changed during the check. Try again',
        );
      }
      await this.audit.log(
        { ...this.entry(user, context, mailbox.id), action, after },
        tx,
      );
    });
  }

  private entry(user: AuthUser, context: RequestContext, mailboxId: string) {
    return {
      organizationId: user.organizationId,
      actorId: user.userId,
      entityType: 'EmailMailbox',
      entityId: mailboxId,
      correlationId: context.requestId,
      ip: context.ip,
    };
  }
}
