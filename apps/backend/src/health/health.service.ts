import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BucketStatus, StorageService } from '../storage/storage.service';

export interface HealthReport {
  status: 'ok' | 'degraded';
  db: 'ok' | 'down';
  /** Boot-time bucket check; does not affect liveness. */
  storage: BucketStatus;
  timestamp: string;
}

const DB_PING_TIMEOUT_MS = 5000;

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async check(): Promise<HealthReport> {
    const dbOk = await this.pingDatabase();
    return {
      status: dbOk ? 'ok' : 'degraded',
      db: dbOk ? 'ok' : 'down',
      storage: this.storage.bucketStatus(),
      timestamp: new Date().toISOString(),
    };
  }

  private async pingDatabase(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), DB_PING_TIMEOUT_MS);
    });
    const ping = this.prisma.$queryRaw`SELECT 1`.then(
      () => true,
      () => false,
    );
    try {
      return await Promise.race([ping, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
