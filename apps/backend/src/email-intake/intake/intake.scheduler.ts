// In-process loop, as the processing worker: a pass starts after the previous one ended.
import { randomUUID } from 'node:crypto';
import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../common/config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { emailIntakeAllowed } from '../intake-flag';
import { MailboxCheckService } from './mailbox-check.service';

const TICK_MS = 60_000;

@Injectable()
export class IntakeScheduler
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(IntakeScheduler.name);
  private timer?: NodeJS.Timeout;
  private current: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly checks: MailboxCheckService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get('WORKER_ENABLED', { infer: true })) return;
    if (!emailIntakeAllowed(this.config)) return;
    if (!this.config.get('EMAIL_INTAKE_ENCRYPTION_KEY', { infer: true })) {
      return;
    }
    this.schedule();
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.current;
  }

  /** Checks every mailbox whose interval has passed, one after another. */
  async runDue(now = new Date()): Promise<void> {
    // Across organisations by design; each check is then scoped to its own.
    const mailboxes = await this.prisma.emailMailbox.findMany({
      where: { enabled: true, testedAt: { not: null } },
      select: {
        organizationId: true,
        intervalMinutes: true,
        lastCheckAt: true,
      },
    });
    for (const mailbox of mailboxes) {
      if (this.stopped) return;
      const due =
        !mailbox.lastCheckAt ||
        mailbox.lastCheckAt.getTime() + mailbox.intervalMinutes * 60_000 <=
          now.getTime();
      if (!due) continue;
      try {
        await this.checks.check(mailbox.organizationId, {
          requestId: randomUUID(),
        });
      } catch (error) {
        // One organisation's failure never stops the others.
        this.logger.error(`Mailbox check failed: ${(error as Error).message}`);
      }
    }
  }

  private schedule(): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.current = this.runDue()
        .catch((error: Error) => {
          this.logger.error(`Mailbox poll failed: ${error.message}`);
        })
        .finally(() => this.schedule());
    }, TICK_MS);
  }
}
