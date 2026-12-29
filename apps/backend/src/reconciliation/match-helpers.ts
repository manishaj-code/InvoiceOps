// Steps shared by confirming, rejecting and reversing a match.
import { Prisma } from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import type { PrismaService } from '../prisma/prisma.service';
import type { OrgTransaction } from '../prisma/tenant-prisma';
import { toMatchPayment, toMatchTxn } from './match-store';
import { classify, scoreCandidate } from './matching/score';
import { transactionNotFound } from './reconciliation.errors';

export async function matchTolerance(
  prisma: PrismaService,
  organizationId: string,
) {
  const row = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { dateToleranceDays: true },
  });
  return row.dateToleranceDays;
}

export async function requireInStatement(
  tx: OrgTransaction,
  statementId: string,
  txnId: string,
) {
  const found = await tx.bankTransaction.findFirst({
    where: { id: txnId, statementId },
    select: { id: true },
  });
  if (!found) throw transactionNotFound();
}

/** Score and reasons for a pair the engine had not suggested. */
export function manualMatch(
  txn: Parameters<typeof toMatchTxn>[0],
  payment: ReturnType<typeof toMatchPayment>,
  amount: Money,
  toleranceDays: number,
) {
  const candidate = scoreCandidate(
    toMatchTxn(txn, amount),
    payment,
    toleranceDays,
  );
  const reasons = [
    ...candidate.reasons,
    {
      signal: 'manual',
      matched: true,
      weight: 0,
      detail: 'Chosen by a person',
    },
  ];
  return {
    matchClass: classify(candidate),
    score: candidate.score.toFixed(2),
    reasons: reasons as unknown as Prisma.InputJsonValue,
  };
}

export async function logDecision(
  audit: AuditService,
  tx: OrgTransaction,
  user: AuthUser,
  context: RequestContext,
  action: 'match.confirmed' | 'match.rejected' | 'match.reversed',
  matchId: string,
  after: Record<string, string | null | undefined>,
) {
  await audit.log(
    {
      organizationId: user.organizationId,
      actorId: user.userId,
      action,
      entityType: 'ReconciliationMatch',
      entityId: matchId,
      after,
      correlationId: context.requestId,
      ip: context.ip,
    },
    tx,
  );
}
