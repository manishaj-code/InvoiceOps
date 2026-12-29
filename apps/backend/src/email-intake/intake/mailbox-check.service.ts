// One check of one mailbox: claim it, finish what is waiting, then take the new mail above
// the checkpoint. Turning intake off or changing the settings stops it between emails.
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { EmailMailbox, EmailMessageStatus, Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { MAIL_PROVIDER, MailProviderError } from '../providers/mail-provider';
import type { MailProvider, MailSession } from '../providers/mail-provider';
import { EmailSettingsService } from '../settings/email-settings.service';
import {
  Download,
  ImportOutcome,
  MessageImporter,
} from './message-import.service';
import { MessageRecorder } from './message-recorder.service';

export const MAX_EMAILS_PER_CHECK = 25;
/** Longer than a session can last; renewed after every email. */
export const LEASE_MS = 10 * 60_000;

export interface CheckResult {
  imported: number;
  held: number;
  ignored: number;
  failed: number;
  /** Will be tried again at a later check. */
  pending: number;
}

/** Reads from this session's folder; messages of an older numbering are gone. */
export function sessionDownload(session: MailSession): Download {
  return (uid, uidValidity, partId, maxBytes) =>
    uidValidity === session.state.uidValidity
      ? session.download(uid, partId, maxBytes)
      : Promise.resolve(null);
}

@Injectable()
export class MailboxCheckService {
  private readonly logger = new Logger(MailboxCheckService.name);
  private readonly worker = `${hostname()}:${randomUUID().slice(0, 8)}`;

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
    private readonly settings: EmailSettingsService,
    private readonly recorder: MessageRecorder,
    private readonly importer: MessageImporter,
    @Inject(MAIL_PROVIDER) private readonly provider: MailProvider,
  ) {}

  /** Null when intake is off for this mailbox or another check holds it. */
  async check(
    organizationId: string,
    context: RequestContext,
  ): Promise<CheckResult | null> {
    const holder = `${this.worker}:${randomUUID()}`;
    const db = this.tenant.forOrg(organizationId);
    const claimed = await db.emailMailbox.updateMany({
      where: {
        enabled: true,
        testedAt: { not: null },
        OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }],
      },
      data: { leaseUntil: new Date(Date.now() + LEASE_MS), lockedBy: holder },
    });
    if (claimed.count === 0) return null;

    const result = { imported: 0, held: 0, ignored: 0, failed: 0, pending: 0 };
    try {
      const mailbox = await this.settings.require(organizationId);
      await this.provider.open(
        {
          host: mailbox.host,
          port: mailbox.port,
          security: mailbox.security,
          emailAddress: mailbox.emailAddress,
          password: this.settings.password(mailbox),
          folder: mailbox.folder,
        },
        (session) => this.read(mailbox, holder, session, context, result),
      );
      const now = new Date();
      await db.emailMailbox.updateMany({
        where: { id: mailbox.id, configVersion: mailbox.configVersion },
        data: { lastCheckAt: now, lastSuccessAt: now, lastError: null },
      });
    } catch (error) {
      await this.recordFailure(organizationId, context, error);
    } finally {
      await db.emailMailbox.updateMany({
        where: { lockedBy: holder },
        data: { leaseUntil: null, lockedBy: null },
      });
    }
    return result;
  }

  private async read(
    mailbox: EmailMailbox,
    holder: string,
    session: MailSession,
    context: RequestContext,
    result: CheckResult,
  ): Promise<void> {
    const { organizationId } = mailbox;
    const db = this.tenant.forOrg(organizationId);
    const run = { context, download: sessionDownload(session), retry: true };
    const count = (outcome: ImportOutcome) => {
      result[outcome.toLowerCase() as keyof CheckResult] += 1;
    };
    /** Renews the lease; false once intake was turned off or reconfigured. */
    const proceed = async (
      data: Prisma.EmailMailboxUpdateManyMutationInput = {},
    ) => {
      const written = await db.emailMailbox.updateMany({
        where: {
          id: mailbox.id,
          configVersion: mailbox.configVersion,
          lockedBy: holder,
          enabled: true,
        },
        data: { ...data, leaseUntil: new Date(Date.now() + LEASE_MS) },
      });
      return written.count === 1;
    };

    const { uidValidity, uidNext } = session.state;
    // The server renumbered the folder: start again at its newest message.
    if (mailbox.uidValidity !== uidValidity) {
      await proceed({ uidValidity, lastUid: uidNext - 1n });
      return;
    }

    const now = Date.now();
    const waiting = await db.emailMessage.findMany({
      where: {
        status: EmailMessageStatus.PENDING,
        OR: [
          { nextRetryAt: { lte: new Date(now) } },
          // A person's release or retry that was interrupted.
          { nextRetryAt: null, updatedAt: { lt: new Date(now - LEASE_MS) } },
        ],
      },
      orderBy: { receivedAt: 'asc' },
      take: MAX_EMAILS_PER_CHECK,
      select: { id: true },
    });
    for (const { id } of waiting) {
      if (!(await proceed())) return;
      count(await this.importer.run(organizationId, id, run));
    }

    const messages = await session.list(
      mailbox.lastUid ?? uidNext - 1n,
      MAX_EMAILS_PER_CHECK,
    );
    for (const message of messages) {
      if (!(await proceed())) return;
      const id = await this.recorder.record(
        organizationId,
        uidValidity,
        message,
      );
      if (id) count(await this.importer.run(organizationId, id, run));
      // Recorded emails are retried from the database, so the checkpoint can move.
      await proceed({ lastUid: message.uid });
    }
  }

  private async recordFailure(
    organizationId: string,
    context: RequestContext,
    error: unknown,
  ): Promise<void> {
    const safe =
      error instanceof MailProviderError || error instanceof AppException;
    const reason = safe
      ? error.message
      : 'The mailbox check could not be completed';
    this.logger.warn(
      `Mailbox check failed (request ${context.requestId}): ${safe ? reason : (error as Error).name}`,
    );
    await this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      const mailbox = await tx.emailMailbox.findFirst();
      if (!mailbox) return;
      await tx.emailMailbox.updateMany({
        where: { id: mailbox.id },
        data: { lastCheckAt: new Date(), lastError: reason },
      });
      // Only a change is audited, not every poll of an unreachable server.
      if (mailbox.lastError === reason) return;
      await this.audit.log(
        {
          organizationId,
          actorId: null,
          action: 'email.check_failed',
          entityType: 'EmailMailbox',
          entityId: mailbox.id,
          after: { reason },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
    });
  }
}
