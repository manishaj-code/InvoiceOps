import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../common/config/env';
import { JobRunnerService } from './job-runner.service';

const IDLE_POLL_MS = 3_000;

/** In-process loop. A new pass starts only after the previous one finished. */
@Injectable()
export class WorkerScheduler
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(WorkerScheduler.name);
  private readonly workerId = `${hostname()}:${randomUUID().slice(0, 8)}`;
  private timer?: NodeJS.Timeout;
  private current: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly runner: JobRunnerService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get('WORKER_ENABLED', { infer: true })) return;
    this.logger.log(`Worker ${this.workerId} started`);
    this.schedule(IDLE_POLL_MS);
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.current;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.current = this.tick();
    }, delayMs);
  }

  private async tick(): Promise<void> {
    let handled = 0;
    try {
      handled = await this.runner.runOnce(
        this.workerId,
        this.config.get('WORKER_CONCURRENCY', { infer: true }),
      );
    } catch (error) {
      this.logger.error(`Queue poll failed: ${(error as Error).message}`);
    }
    // Drain a backlog without pausing; otherwise wait.
    this.schedule(handled > 0 ? 0 : IDLE_POLL_MS);
  }
}
