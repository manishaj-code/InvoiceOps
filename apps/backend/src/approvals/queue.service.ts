// The two review queues (docs/17): invoices waiting for an approver, and
// invoices waiting for the accountant to review or correct.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import { skipTake } from '../common/http/pagination';
import { CAPABILITIES, Capability } from '../common/permissions';
import { invoiceSummary, LIST_INCLUDE } from '../invoices/invoice.views';
import { OrgClient, TenantPrisma } from '../prisma/tenant-prisma';
import type { ApprovalQueueDto, ReviewQueue } from './dto/approval.dto';

const QUEUES: Record<
  ReviewQueue,
  { capability: Capability; where: Prisma.InvoiceWhereInput }
> = {
  approver: {
    capability: 'invoice.approve',
    where: {
      deletedAt: null,
      processingStatus: 'SUCCEEDED',
      reviewStatus: 'REVIEWED',
      approvalStatus: 'PENDING',
    },
  },
  accountant: {
    capability: 'invoice.correct',
    where: {
      deletedAt: null,
      processingStatus: 'SUCCEEDED',
      reviewStatus: 'NEEDS_REVIEW',
    },
  },
};

const QUEUE_INCLUDE = {
  ...LIST_INCLUDE,
  validations: {
    orderBy: { runAt: 'desc' },
    take: 1,
    select: { status: true },
  },
  approvals: {
    where: { action: 'SUBMITTED' },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { createdAt: true },
  },
} satisfies Prisma.InvoiceInclude;

@Injectable()
export class QueueService {
  constructor(private readonly tenant: TenantPrisma) {}

  async list(user: AuthUser, query: ApprovalQueueDto) {
    const queue =
      query.queue ?? (this.may(user, 'approver') ? 'approver' : 'accountant');
    if (!this.may(user, queue)) {
      throw new AppException(
        'FORBIDDEN',
        `Your role does not work the ${queue} queue`,
      );
    }
    const db = this.tenant.forOrg(user.organizationId);
    const q = query.q?.trim();
    const contains = { contains: q, mode: 'insensitive' } as const;
    const where: Prisma.InvoiceWhereInput = {
      ...QUEUES[queue].where,
      ...(q && {
        OR: [{ invoiceNumber: contains }, { vendor: { name: contains } }],
      }),
    };
    const [rows, total] = await Promise.all([
      db.invoice.findMany({
        where,
        // Longest waiting first; the id keeps pages from overlapping.
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        include: QUEUE_INCLUDE,
        ...skipTake(query),
      }),
      db.invoice.count({ where }),
    ]);
    const names = await this.memberNames(
      db,
      rows.flatMap((row) => row.submittedById ?? []),
    );
    const items = rows.map((row) => ({
      ...invoiceSummary(row),
      queue,
      version: row.version,
      validationStatus: row.validations[0]?.status ?? null,
      submittedBy: row.submittedById
        ? {
            id: row.submittedById,
            name: names.get(row.submittedById) ?? null,
          }
        : null,
      submittedAt: row.approvals[0]?.createdAt.toISOString() ?? null,
    }));
    return { items, total };
  }

  /** What needs this user's action; a queue they do not work is null. */
  async count(user: AuthUser) {
    const db = this.tenant.forOrg(user.organizationId);
    const one = (queue: ReviewQueue) =>
      this.may(user, queue)
        ? db.invoice.count({ where: QUEUES[queue].where })
        : Promise.resolve(null);
    const [approver, accountant] = await Promise.all([
      one('approver'),
      one('accountant'),
    ]);
    return { approver, accountant, total: (approver ?? 0) + (accountant ?? 0) };
  }

  private may(user: AuthUser, queue: ReviewQueue): boolean {
    return CAPABILITIES[QUEUES[queue].capability].some((r) => r === user.role);
  }

  private async memberNames(db: OrgClient, userIds: string[]) {
    const members = userIds.length
      ? await db.organizationMember.findMany({
          where: { userId: { in: userIds } },
          select: { user: { select: { id: true, name: true } } },
        })
      : [];
    return new Map(members.map((m) => [m.user.id, m.user.name]));
  }
}
