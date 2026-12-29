import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { PrismaService } from '../prisma/prisma.service';
import type { AuditAction } from './audit-actions';

export interface AuditEntry {
  organizationId: string;
  actorId?: string | null;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  /** Snapshots must never contain password hashes, tokens or secrets. */
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  correlationId?: string;
  ip?: string;
}

/** The root client or a transaction client. */
export interface AuditWriter {
  auditLog: {
    create(args: {
      data: Prisma.AuditLogUncheckedCreateInput;
    }): PromiseLike<unknown>;
  };
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantPrisma,
  ) {}

  /** Pass the transaction of the mutation so both commit or neither does. */
  async log(entry: AuditEntry, tx?: AuditWriter): Promise<void> {
    const writer: AuditWriter = tx ?? this.prisma;
    await writer.auditLog.create({ data: entry });
  }

  list(organizationId: string, entityType: string, entityId: string) {
    return this.tenant.forOrg(organizationId).auditLog.findMany({
      where: { entityType, entityId },
      orderBy: { createdAt: 'desc' },
      include: { actor: { select: { id: true, name: true } } },
    });
  }
}
