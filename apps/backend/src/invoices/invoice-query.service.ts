import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AppException } from '../common/exceptions/app.exception';
import { skipTake } from '../common/http/pagination';
import { TenantPrisma } from '../prisma/tenant-prisma';
import type { ListInvoicesDto } from './dto/list-invoices.dto';
import { invoiceListOrder, invoiceListWhere } from './invoice-list.filters';
import {
  DETAIL_INCLUDE,
  invoiceDetail,
  invoiceSummary,
  jobView,
  LIST_INCLUDE,
} from './invoice.views';

export interface ActivityItem {
  id: string;
  source: 'AUDIT' | 'APPROVAL';
  action: string;
  actor: { id: string; name: string } | null;
  comment: string | null;
  details: unknown;
  createdAt: string;
}

export const invoiceNotFound = () =>
  new AppException('NOT_FOUND', 'Invoice not found');

@Injectable()
export class InvoiceQueryService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
  ) {}

  async list(organizationId: string, query: ListInvoicesDto) {
    const invoices = this.tenant.forOrg(organizationId).invoice;
    const where = invoiceListWhere(query);
    const [rows, total] = await Promise.all([
      invoices.findMany({
        where,
        orderBy: invoiceListOrder(query.sort),
        include: LIST_INCLUDE,
        ...skipTake(query),
      }),
      invoices.count({ where }),
    ]);
    return { items: rows.map(invoiceSummary), total };
  }

  async detail(organizationId: string, id: string) {
    const row = await this.tenant.forOrg(organizationId).invoice.findFirst({
      where: { id, deletedAt: null },
      include: DETAIL_INCLUDE,
    });
    if (!row) throw invoiceNotFound();
    return invoiceDetail(row);
  }

  /** Processing state for the status timeline: every attempt, newest first. */
  async job(organizationId: string, id: string) {
    const row = await this.tenant.forOrg(organizationId).invoice.findFirst({
      where: { id, deletedAt: null },
      select: {
        processingStatus: true,
        jobs: { orderBy: { attempt: 'desc' } },
      },
    });
    if (!row) throw invoiceNotFound();
    const attempts = row.jobs.map(jobView);
    return {
      processingStatus: row.processingStatus,
      latest: attempts[0] ?? null,
      attempts,
    };
  }

  /** Audit entries and approval decisions of one invoice, newest first. */
  async activity(organizationId: string, id: string): Promise<ActivityItem[]> {
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!invoice) throw invoiceNotFound();

    const [entries, approvals] = await Promise.all([
      this.audit.list(organizationId, 'Invoice', id),
      db.approval.findMany({ where: { invoiceId: id } }),
    ]);
    // Approval has no user relation; resolve names through memberships.
    const members = approvals.length
      ? await db.organizationMember.findMany({
          where: { userId: { in: approvals.map((a) => a.userId) } },
          select: { user: { select: { id: true, name: true } } },
        })
      : [];
    const actors = new Map(members.map((m) => [m.user.id, m.user]));

    const items: ActivityItem[] = [
      ...entries.map((entry) => ({
        id: entry.id,
        source: 'AUDIT' as const,
        action: entry.action,
        actor: entry.actor,
        comment: null,
        details: entry.after,
        createdAt: entry.createdAt.toISOString(),
      })),
      ...approvals.map((approval) => ({
        id: approval.id,
        source: 'APPROVAL' as const,
        action: approval.action,
        actor: actors.get(approval.userId) ?? null,
        comment: approval.comment,
        details: null,
        createdAt: approval.createdAt.toISOString(),
      })),
    ];
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
