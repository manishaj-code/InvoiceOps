import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Env } from '../common/config/env';
import { parseSort, skipTake } from '../common/http/pagination';
import { Money } from '../common/money/money';
import { PrismaService } from '../prisma/prisma.service';
import { rawTable } from '../prisma/raw-table';
import { OrgClient, TenantPrisma } from '../prisma/tenant-prisma';
import { memberNames } from '../users/member-names';
import { paymentNotFound } from './allocation.service';
import type { AllocationFilter, ListPaymentsDto } from './dto/payment.dto';
import {
  allocationView,
  PAYMENT_INCLUDE,
  paymentSummary,
} from './payment.views';

const SORT_FIELDS = [
  'paymentDate',
  'paymentNumber',
  'amount',
  'createdAt',
] as const;

@Injectable()
export class PaymentQueryService {
  private readonly url: string;

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.url = config.get('DATABASE_URL', { infer: true });
  }

  async list(organizationId: string, query: ListPaymentsDto) {
    const db = this.tenant.forOrg(organizationId);
    const where = await this.where(organizationId, query);
    const sort = parseSort(query.sort, SORT_FIELDS, {
      field: 'paymentDate',
      direction: 'desc',
    });
    const [rows, total] = await Promise.all([
      db.payment.findMany({
        where,
        include: PAYMENT_INCLUDE,
        orderBy: [{ [sort.field]: sort.direction }, { paymentNumber: 'desc' }],
        ...skipTake(query),
      }),
      db.payment.count({ where }),
    ]);
    return { items: rows.map(paymentSummary), total };
  }

  async detail(organizationId: string, id: string) {
    const db = this.tenant.forOrg(organizationId);
    const row = await db.payment.findFirst({
      where: { id },
      include: {
        vendor: PAYMENT_INCLUDE.vendor,
        matches: PAYMENT_INCLUDE.matches,
      },
    });
    if (!row) throw paymentNotFound();

    const [allocations, matches, activity] = await Promise.all([
      db.paymentAllocation.findMany({
        where: { paymentId: id },
        include: {
          invoice: {
            select: { id: true, invoiceNumber: true, paymentStatus: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      db.reconciliationMatch.findMany({
        where: { paymentId: id },
        include: { bankTransaction: true },
        orderBy: { id: 'asc' },
      }),
      this.activity(db, id),
    ]);
    const actor = await memberNames(db, [
      row.createdById,
      ...allocations.flatMap((a) => [a.createdById, a.reversedById]),
      ...activity.map((entry) => entry.actorId),
    ]);
    return {
      ...paymentSummary({
        ...row,
        allocations: allocations.filter((a) => !a.reversedAt),
      }),
      notes: row.notes,
      createdBy: actor(row.createdById),
      allocations: allocations.map((allocation) => ({
        ...allocationView(allocation, actor),
        invoice: allocation.invoice,
      })),
      matches: matches.map((match) => ({
        id: match.id,
        status: match.status,
        matchedAmount: match.matchedAmount
          ? Money.fromDecimal(match.matchedAmount).toString()
          : null,
        transaction: {
          id: match.bankTransaction.id,
          txnDate: match.bankTransaction.txnDate.toISOString().slice(0, 10),
          description: match.bankTransaction.description,
          reference: match.bankTransaction.reference,
          signedAmount: Money.fromDecimal(
            match.bankTransaction.signedAmount,
          ).toString(),
        },
      })),
      activity: activity.map((entry) => ({
        id: entry.id,
        action: entry.action,
        actor: actor(entry.actorId),
        details: entry.after,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  }

  /** The payment's own entries and the allocation entries that name it. */
  private activity(db: OrgClient, paymentId: string) {
    return db.auditLog.findMany({
      where: {
        OR: [
          { entityType: 'Payment', entityId: paymentId },
          {
            action: { in: ['allocation.create', 'allocation.reverse'] },
            after: { path: ['paymentId'], equals: paymentId },
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async where(
    organizationId: string,
    query: ListPaymentsDto,
  ): Promise<Prisma.PaymentWhereInput> {
    const day = (value: string) => new Date(`${value}T00:00:00Z`);
    const contains = query.q?.trim();
    return {
      ...(query.vendorId && { vendorId: query.vendorId }),
      ...(query.status && { status: query.status }),
      ...((query.from || query.to) && {
        paymentDate: {
          ...(query.from && { gte: day(query.from) }),
          ...(query.to && { lte: day(query.to) }),
        },
      }),
      ...(query.allocation && {
        id: {
          in: await this.idsByAllocation(organizationId, query.allocation),
        },
      }),
      ...(contains && {
        OR: [
          { paymentNumber: { contains, mode: 'insensitive' } },
          { reference: { contains, mode: 'insensitive' } },
          { vendor: { name: { contains, mode: 'insensitive' } } },
        ],
      }),
    };
  }

  /** A sum cannot be compared in a Prisma filter, so it is selected in SQL. */
  private async idsByAllocation(
    organizationId: string,
    filter: AllocationFilter,
  ): Promise<string[]> {
    const compare =
      filter === 'UNALLOCATED' ? Prisma.raw('>') : Prisma.raw('<=');
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT p."id"
      FROM ${rawTable(this.url, 'Payment')} p
      LEFT JOIN ${rawTable(this.url, 'PaymentAllocation')} a
        ON a."paymentId" = p."id" AND a."reversedAt" IS NULL
      WHERE p."organizationId" = ${organizationId}::uuid
        AND p."status" = 'RECORDED'
      GROUP BY p."id", p."amount"
      HAVING p."amount" - COALESCE(SUM(a."amount"), 0) ${compare} 0`;
    return rows.map((row) => row.id);
  }
}
