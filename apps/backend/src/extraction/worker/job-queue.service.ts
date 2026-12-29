// The database-backed queue (docs/05). Runs across organizations by design: the
// worker is a system process, and every write to tenant data is keyed by the
// claimed job's own organizationId.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, ProcessingJob } from '@prisma/client';
import type { Env } from '../../common/config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { rawTable } from '../../prisma/raw-table';

export const LEASE_MS = 60_000;

export type JobUpdate = Prisma.ProcessingJobUncheckedUpdateManyInput;

@Injectable()
export class JobQueueService {
  private readonly table: Prisma.Sql;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.table = rawTable(
      config.get('DATABASE_URL', { infer: true }),
      'ProcessingJob',
    );
  }

  /**
   * Leases up to `limit` due jobs to `workerId`. SKIP LOCKED makes concurrent
   * claimers take different rows; an expired lease makes a job claimable again.
   */
  async claim(
    workerId: string,
    limit: number,
    leaseMs: number = LEASE_MS,
  ): Promise<ProcessingJob[]> {
    // Job times are written by the application, so they are compared with the
    // application clock too: the database clock may differ by several seconds.
    // Prisma DateTime columns hold UTC without a time zone.
    const instant = new Date().toISOString();
    const now = Prisma.sql`(${instant}::timestamptz AT TIME ZONE 'utc')`;
    const claimed = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE ${this.table} SET
        "status" = 'RUNNING',
        "lockedBy" = ${workerId},
        "leaseUntil" = ${now} + ${leaseMs} * interval '1 millisecond',
        "attempts" = "attempts" + 1,
        "startedAt" = COALESCE("startedAt", ${now}),
        "updatedAt" = ${now}
      WHERE "id" IN (
        SELECT "id" FROM ${this.table}
        WHERE ("status" IN ('PENDING', 'WAITING') AND "nextRunAt" <= ${now})
           OR ("status" = 'RUNNING' AND "leaseUntil" < ${now})
        ORDER BY "nextRunAt"
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id"`;
    if (claimed.length === 0) return [];
    return this.prisma.processingJob.findMany({
      where: { id: { in: claimed.map((row) => row.id) } },
      orderBy: { nextRunAt: 'asc' },
    });
  }

  /** Writes only while the lease is still ours; false means it was lost. */
  async update(
    job: ProcessingJob,
    workerId: string,
    data: JobUpdate,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<boolean> {
    const result = await tx.processingJob.updateMany({
      where: {
        id: job.id,
        organizationId: job.organizationId,
        lockedBy: workerId,
      },
      data,
    });
    return result.count === 1;
  }

  heartbeat(job: ProcessingJob, workerId: string): Promise<boolean> {
    return this.update(job, workerId, {
      leaseUntil: new Date(Date.now() + LEASE_MS),
    });
  }
}
