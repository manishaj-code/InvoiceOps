import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PaginationQueryDto,
  parseSort,
  skipTake,
} from '../common/http/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { memberNames } from '../users/member-names';
import type { ListTransactionsDto } from './dto/reconciliation.dto';
import { findingFor } from './findings/finding';
import { MATCH_PAYMENT_INCLUDE, toMatchPayment } from './match-store';
import { matchTolerance } from './match-helpers';
import { statementNotFound } from './reconciliation.errors';
import {
  statementView,
  TransactionView,
  transactionView,
  TXN_INCLUDE,
} from './reconciliation.views';
import {
  categoryOf,
  openClass,
  summarize,
  SUMMARY_SELECT,
  SummaryTxn,
} from './summary';

/** `sort=date|amount:asc|desc`. */
function order(
  sort: string | undefined,
): Prisma.BankTransactionOrderByWithRelationInput {
  const { field, direction } = parseSort(sort, ['date', 'amount'] as const, {
    field: 'date',
    direction: 'asc',
  });
  if (field === 'date') return { txnDate: direction };
  // Money out is negative, so ascending puts the largest debit first.
  return { signedAmount: direction === 'desc' ? 'asc' : 'desc' };
}

function search(q: string): Prisma.BankTransactionWhereInput {
  const contains = { contains: q, mode: 'insensitive' as const };
  const amount = /^\d{1,16}(\.\d{1,2})?$/.test(q.replace(/,/g, ''))
    ? q.replace(/,/g, '')
    : null;
  return {
    OR: [
      { description: contains },
      { reference: contains },
      {
        matches: {
          some: {
            status: { in: ['SUGGESTED', 'CONFIRMED'] },
            payment: {
              OR: [
                { paymentNumber: contains },
                { vendor: { name: contains } },
                {
                  allocations: {
                    some: {
                      reversedAt: null,
                      invoice: { invoiceNumber: contains },
                    },
                  },
                },
              ],
            },
          },
        },
      },
      ...(amount ? [{ signedAmount: { in: [amount, `-${amount}`] } }] : []),
    ],
  };
}

@Injectable()
export class ReconciliationQueryService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
  ) {}

  /** Imported statements, newest first, with their counts and last run. */
  async list(organizationId: string, query: PaginationQueryDto) {
    const db = this.tenant.forOrg(organizationId);
    const [statements, total, tolerance] = await Promise.all([
      db.bankStatement.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...skipTake(query),
      }),
      db.bankStatement.count(),
      matchTolerance(this.prisma, organizationId),
    ]);
    const ids = statements.map((statement) => statement.id);
    const [transactions, runs] = await Promise.all([
      db.bankTransaction.findMany({
        where: { statementId: { in: ids } },
        select: SUMMARY_SELECT,
      }),
      db.reconciliation.findMany({
        where: { statementId: { in: ids } },
        select: { statementId: true, runAt: true },
        orderBy: { runAt: 'desc' },
      }),
    ]);
    const items = statements.map((statement) => ({
      ...statementView(statement),
      lastRunAt:
        runs
          .find((run) => run.statementId === statement.id)
          ?.runAt.toISOString() ?? null,
      summary: summarize(
        transactions.filter((t) => t.statementId === statement.id),
        tolerance,
      ),
    }));
    return { items, total };
  }

  /** The figures of every bank row of the organization. */
  async overview(organizationId: string) {
    const db = this.tenant.forOrg(organizationId);
    const [rows, statements, tolerance] = await Promise.all([
      db.bankTransaction.findMany({ select: SUMMARY_SELECT }),
      db.bankStatement.count(),
      matchTolerance(this.prisma, organizationId),
    ]);
    return { statements, ...summarize(rows, tolerance) };
  }

  async detail(
    organizationId: string,
    statementId: string,
    query: ListTransactionsDto,
  ) {
    const db = this.tenant.forOrg(organizationId);
    const statement = await db.bankStatement.findFirst({
      where: { id: statementId },
    });
    if (!statement) throw statementNotFound();

    const [all, run, tolerance] = await Promise.all([
      db.bankTransaction.findMany({
        where: { statementId },
        select: SUMMARY_SELECT,
      }),
      db.reconciliation.findFirst({
        where: { statementId },
        orderBy: { runAt: 'desc' },
      }),
      matchTolerance(this.prisma, organizationId),
    ]);
    const idsWhere = (test: (txn: SummaryTxn) => boolean) => ({
      id: { in: all.filter(test).map((t) => t.id) },
    });
    const where: Prisma.BankTransactionWhereInput = {
      statementId,
      ...(query.state && { reconState: query.state }),
      AND: [
        ...(query.matchClass
          ? [idsWhere((t) => openClass(t) === query.matchClass)]
          : []),
        ...(query.category
          ? [idsWhere((t) => categoryOf(t, tolerance) === query.category)]
          : []),
        ...(query.q ? [search(query.q)] : []),
      ],
    };
    const [rows, total] = await Promise.all([
      db.bankTransaction.findMany({
        where,
        include: TXN_INCLUDE,
        orderBy: [order(query.sort), { rowNumber: 'asc' }],
        ...skipTake(query),
      }),
      db.bankTransaction.count({ where }),
    ]);
    const views = rows.map(transactionView);
    return {
      data: {
        ...statementView(statement),
        importErrors: statement.importErrors ?? [],
        lastRun: run && {
          id: run.id,
          runAt: run.runAt.toISOString(),
          runBy: (await memberNames(db, [run.runById]))(run.runById),
        },
        summary: summarize(all, tolerance),
        transactions: await this.explained(
          organizationId,
          views,
          tolerance,
          !!run,
        ),
      },
      total,
    };
  }

  /** Each row with its finding, and who took each decision on it. */
  private async explained(
    organizationId: string,
    views: TransactionView[],
    tolerance: number,
    matchingRun: boolean,
  ) {
    const db = this.tenant.forOrg(organizationId);
    const actors = views.flatMap((view) =>
      view.matches.flatMap((m) =>
        [m.decidedById, m.reversedById].filter((id): id is string => !!id),
      ),
    );
    const [payments, nameOf] = await Promise.all([
      db.payment.findMany({
        // Every currency: a payment in another one explains an unmatched row.
        where: { status: 'RECORDED' },
        include: MATCH_PAYMENT_INCLUDE,
      }),
      memberNames(db, [...new Set(actors)]),
    ]);
    const open = payments.map(toMatchPayment);
    return views.map((view) => ({
      ...view,
      finding: findingFor(view, tolerance, {
        payments: open,
        matchingRun,
        rejected: new Set(
          view.matches.flatMap((m) =>
            m.status === 'REJECTED' && m.payment ? [m.payment.id] : [],
          ),
        ),
        reversed: new Set(
          view.matches.flatMap((m) =>
            m.status === 'REVERSED' && m.payment ? [m.payment.id] : [],
          ),
        ),
      }),
      matches: view.matches.map((match) => ({
        ...match,
        decidedBy: match.decidedById ? nameOf(match.decidedById) : null,
        reversedBy: match.reversedById ? nameOf(match.reversedById) : null,
      })),
    }));
  }
}
