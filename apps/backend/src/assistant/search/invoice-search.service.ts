// Searches the organization's invoices for the chat and returns one page as invoice cards,
// with the total number and value of everything that matched. Read-only.
import { Injectable } from '@nestjs/common';
import { ApprovalStatus, Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth-user';
import { Money } from '../../common/money/money';
import { displayStatusWhere } from '../../invoices/invoice-list.filters';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { AssistantResultsService } from '../assistant-results.service';
import type { ChatCard, InvoiceSearch } from '../chat/cards';
import { toCardRow } from '../chat/invoice-row';
import { resolvePeriod, type DateWindow } from '../kpi/period';
import {
  assertOwnedInvoices,
  findVendors,
  MAX_VENDOR_CHOICES,
} from './lookups';
import {
  SEARCH_PAGE_SIZE,
  type InvoiceSearchQuery,
  type SearchPayment,
  type SearchStatus,
} from './search.types';

const STATUS_LABELS: Record<SearchStatus, string> = {
  pending_approval: 'Waiting for approval',
  approved: 'Approved',
  rejected: 'Rejected',
  needs_review: 'Needs review',
  failed: 'Extraction failed',
  processing: 'Being processed',
};

const PAYMENT_LABELS: Record<SearchPayment, string> = {
  paid: 'Paid',
  partially_paid: 'Partly paid',
  outstanding: 'Approved, unpaid or partly paid',
  overdue: 'Approved, not fully paid and past the due date',
};

const DATE_LABELS = {
  invoice: 'Invoice date',
  uploaded: 'Upload date',
  due: 'Due date',
};

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

function statusWhere(status: SearchStatus): Prisma.InvoiceWhereInput {
  switch (status) {
    case 'pending_approval':
      // The approver's queue: submitted and not yet decided.
      return {
        processingStatus: 'SUCCEEDED',
        reviewStatus: 'REVIEWED',
        approvalStatus: 'PENDING',
      };
    case 'processing':
      return {
        processingStatus: { in: ['UPLOADED', 'QUEUED', 'PROCESSING'] },
      };
    case 'approved':
      return displayStatusWhere('APPROVED');
    case 'rejected':
      return displayStatusWhere('REJECTED');
    case 'needs_review':
      return displayStatusWhere('NEEDS_REVIEW');
    case 'failed':
      return displayStatusWhere('FAILED');
  }
}

function paymentWhere(
  payment: SearchPayment,
  today: Date,
): Prisma.InvoiceWhereInput {
  const open: Prisma.InvoiceWhereInput = {
    approvalStatus: ApprovalStatus.APPROVED,
    paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] },
  };
  switch (payment) {
    case 'paid':
      return { paymentStatus: 'PAID' };
    case 'partially_paid':
      return { paymentStatus: 'PARTIALLY_PAID' };
    case 'outstanding':
      return open;
    case 'overdue':
      return {
        ...open,
        dueDate: { lt: day(today.toISOString().slice(0, 10)) },
      };
  }
}

function dateWhere(
  field: keyof typeof DATE_LABELS,
  { from, to }: DateWindow,
): Prisma.InvoiceWhereInput {
  if (!from || !to) return {};
  if (field === 'uploaded') {
    // A timestamp: up to the start of the day after the last one.
    const end = new Date(day(to).getTime() + 24 * 60 * 60 * 1000);
    return { createdAt: { gte: day(from), lt: end } };
  }
  const range = { gte: day(from), lte: day(to) };
  return field === 'due' ? { dueDate: range } : { invoiceDate: range };
}

function amountWhere(
  query: InvoiceSearchQuery,
): Prisma.InvoiceWhereInput | null {
  const { over, under, atLeast, atMost } = query;
  if (!over && !under && !atLeast && !atMost) return null;
  return { totalAmount: { gt: over, lt: under, gte: atLeast, lte: atMost } };
}

function amountFilters(query: InvoiceSearchQuery) {
  const parts = [
    query.over && `over ${query.over}`,
    query.under && `under ${query.under}`,
    query.atLeast && `at least ${query.atLeast}`,
    query.atMost && `at most ${query.atMost}`,
  ].filter(Boolean);
  if (!parts.length) return [];
  const unit = query.currency ?? "each invoice's own currency";
  return [{ label: 'Amount', value: `${parts.join(', ')} (in ${unit})` }];
}

@Injectable()
export class InvoiceSearchService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly results: AssistantResultsService,
  ) {}

  async search(
    user: AuthUser,
    query: InvoiceSearchQuery,
    currentUpload: string[],
    today: Date = new Date(),
  ): Promise<ChatCard[]> {
    const { organizationId } = user;
    const current = query.scope === 'current_upload';
    if (current && currentUpload.length === 0) {
      return [
        {
          type: 'text',
          text: 'Nothing has been uploaded in this chat yet.',
          tone: 'info',
        },
      ];
    }
    if (current) {
      await assertOwnedInvoices(this.tenant, organizationId, currentUpload);
    }

    let vendor: { id: string; name: string } | undefined;
    if (query.vendor) {
      const found = await findVendors(
        this.tenant,
        organizationId,
        query.vendor,
      );
      if (found.length === 0) {
        return [
          {
            type: 'text',
            text: `I found no vendor matching "${query.vendor}".`,
            tone: 'info',
          },
        ];
      }
      if (found.length > 1) {
        return [
          {
            type: 'clarification',
            question: `More than one vendor matches "${query.vendor}". Which one do you mean?`,
            choices: found
              .slice(0, MAX_VENDOR_CHOICES)
              .map((match) => `Show all invoices from ${match.name}`),
          },
        ];
      }
      vendor = found[0];
    }

    const window = resolvePeriod(query.period ?? 'all_time', today);
    const dateField = query.dateField ?? 'invoice';
    const and: Prisma.InvoiceWhereInput[] = [dateWhere(dateField, window)];
    if (query.status) and.push(statusWhere(query.status));
    if (query.payment) and.push(paymentWhere(query.payment, today));
    if (query.currency) and.push({ currency: query.currency });
    const amounts = amountWhere(query);
    if (amounts) and.push(amounts);
    if (current) and.push({ id: { in: currentUpload } });
    const where: Prisma.InvoiceWhereInput = {
      deletedAt: null,
      vendorId: vendor?.id,
      AND: and,
    };

    const db = this.tenant.forOrg(organizationId);
    const page = Number(query.page ?? '1');
    const [total, rows, sums] = await Promise.all([
      db.invoice.count({ where }),
      db.invoice.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * SEARCH_PAGE_SIZE,
        take: SEARCH_PAGE_SIZE,
        select: { id: true },
      }),
      db.invoice.groupBy({
        by: ['currency'],
        where: {
          AND: [
            where,
            { totalAmount: { not: null }, currency: { not: null } },
            // Rejected and void invoices are not money owed or spent.
            query.status === 'rejected'
              ? {}
              : {
                  approvalStatus: { not: ApprovalStatus.REJECTED },
                  paymentStatus: { not: 'VOID' },
                },
          ],
        },
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
    ]);

    const invoices = rows.length
      ? await this.results.invoices(
          user,
          rows.map(({ id }) => id),
        )
      : [];
    const totals: InvoiceSearch['totals'] = sums
      .map((group) => ({
        currency: group.currency!,
        amount: Money.fromDecimal(group._sum.totalAmount!).toString(),
        count: group._count._all,
      }))
      .sort((a, b) => a.currency.localeCompare(b.currency));

    const notes: string[] = [];
    const summed = totals.reduce((count, entry) => count + entry.count, 0);
    if (summed < total) {
      notes.push(
        `Not in the totals (rejected, void, or without an amount or currency): ${total - summed}.`,
      );
    }
    if (query.status === 'pending_approval') {
      notes.push('Only submitted invoices wait for approval.');
    }

    return [
      {
        type: 'invoices',
        scope: current ? 'current_upload' : 'organization',
        title: `${total} matching invoice${total === 1 ? '' : 's'}`,
        invoices: invoices.map(toCardRow),
        search: {
          query: { ...query, ...(vendor && { vendor: vendor.name }) },
          total,
          page,
          pageSize: SEARCH_PAGE_SIZE,
          filters: [
            ...(query.status
              ? [{ label: 'State', value: STATUS_LABELS[query.status] }]
              : []),
            ...(query.payment
              ? [{ label: 'Payment', value: PAYMENT_LABELS[query.payment] }]
              : []),
            ...(vendor ? [{ label: 'Vendor', value: vendor.name }] : []),
            ...(query.currency
              ? [{ label: 'Currency', value: query.currency }]
              : []),
            ...amountFilters(query),
            ...(query.period
              ? [{ label: DATE_LABELS[dateField], value: window.label }]
              : []),
          ],
          totals,
          notes,
        },
      },
    ];
  }
}
