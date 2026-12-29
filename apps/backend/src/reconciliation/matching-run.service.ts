// One matching run over a statement: replaces its open suggestions and records
// what was proposed. Confirmed and rejected matches are never touched.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import { PrismaService } from '../prisma/prisma.service';
import {
  absoluteAmount,
  isOutgoing,
  MATCH_PAYMENT_INCLUDE,
  refreshTxnStates,
  sumMatched,
  toMatchPayment,
  toMatchTxn,
} from './match-store';
import { MATCHING } from './matching.config';
import { pairKey, SettledTxn, suggest } from './matching/suggest';
import { statementNotFound } from './reconciliation.errors';
import { ReconSummary, summarize, SUMMARY_SELECT } from './summary';

@Injectable()
export class MatchingRunService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    private readonly locks: RowLocks,
    private readonly audit: AuditService,
  ) {}

  async run(
    user: AuthUser,
    statementId: string,
    context: RequestContext,
  ): Promise<{
    reconciliationId: string;
    suggestions: number;
    summary: ReconSummary;
  }> {
    const { organizationId, userId } = user;
    const db = this.tenant.forOrg(organizationId);
    const { dateToleranceDays } =
      await this.prisma.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { dateToleranceDays: true },
      });

    return db.$transaction(async (tx) => {
      const statement = await tx.bankStatement.findFirst({
        where: { id: statementId },
        select: { id: true },
      });
      if (!statement) throw statementNotFound();

      const ids = (
        await tx.bankTransaction.findMany({
          where: { statementId },
          select: { id: true },
        })
      ).map((row) => row.id);
      // A confirm on one of these rows waits until the run has finished.
      if (ids.length)
        await this.locks.bankTransactions(tx, organizationId, ids);
      await tx.reconciliationMatch.deleteMany({
        where: { status: 'SUGGESTED', bankTransactionId: { in: ids } },
      });

      const suggestions = await this.suggestions(tx, ids, dateToleranceDays);
      const run = await tx.reconciliation.create({
        data: {
          organizationId,
          statementId,
          runById: userId,
          params: {
            dateToleranceDays,
            weights: MATCHING.weights,
            probableMinScore: MATCHING.probableMinScore,
          },
        },
      });
      await tx.reconciliationMatch.createMany({
        data: suggestions.map((s) => ({
          organizationId,
          reconciliationId: run.id,
          bankTransactionId: s.bankTransactionId,
          paymentId: s.paymentId,
          matchClass: s.matchClass,
          score: s.score.toFixed(2),
          reasons: s.reasons as unknown as Prisma.InputJsonValue,
          matchedAmount: s.amount?.toString() ?? null,
        })),
      });
      await refreshTxnStates(tx, ids);

      const summary = summarize(
        await tx.bankTransaction.findMany({
          where: { statementId },
          select: SUMMARY_SELECT,
        }),
        dateToleranceDays,
      );
      await tx.reconciliation.updateMany({
        where: { id: run.id },
        data: { summary: summary as unknown as Prisma.InputJsonValue },
      });
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'match.suggested',
          entityType: 'Reconciliation',
          entityId: run.id,
          after: {
            statementId,
            suggestions: suggestions.length,
            byClass: summary.byClass,
          },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return {
        reconciliationId: run.id,
        suggestions: suggestions.length,
        summary,
      };
    }, MONEY_TRANSACTION);
  }

  private async suggestions(
    tx: OrgTransaction,
    ids: string[],
    toleranceDays: number,
  ) {
    const rows = await tx.bankTransaction.findMany({
      where: { id: { in: ids } },
      include: {
        matches: { where: { status: { in: ['CONFIRMED', 'REJECTED'] } } },
      },
      orderBy: [{ txnDate: 'asc' }, { rowNumber: 'asc' }],
    });
    const open = rows.filter(isOutgoing).flatMap((row) => {
      const confirmed = sumMatched(
        row.matches.filter((m) => m.status === 'CONFIRMED'),
      );
      const remaining = absoluteAmount(row).sub(confirmed);
      return remaining.cmp(Money.zero()) > 0
        ? [toMatchTxn(row, remaining)]
        : [];
    });
    if (!open.length) return [];

    const currencies = [...new Set(open.map((txn) => txn.currency))];
    const payments = await tx.payment.findMany({
      where: { status: 'RECORDED', currency: { in: currencies } },
      include: MATCH_PAYMENT_INCLUDE,
    });
    const settledRows = await tx.bankTransaction.findMany({
      where: {
        currency: { in: currencies },
        signedAmount: { lt: 0 },
        matches: { some: { status: 'CONFIRMED' } },
      },
      include: { matches: { where: { status: 'CONFIRMED' } } },
    });
    const settled: SettledTxn[] = settledRows.map((row) => ({
      ...toMatchTxn(row, absoluteAmount(row)),
      paymentIds: row.matches.flatMap((m) =>
        m.paymentId ? [m.paymentId] : [],
      ),
    }));
    const rejected = new Set(
      rows.flatMap((row) =>
        row.matches
          .filter((m) => m.status === 'REJECTED' && m.paymentId)
          .map((m) => pairKey(row.id, m.paymentId!)),
      ),
    );

    return suggest({
      transactions: open,
      payments: payments.map(toMatchPayment),
      settled,
      rejected,
      toleranceDays,
    });
  }
}
