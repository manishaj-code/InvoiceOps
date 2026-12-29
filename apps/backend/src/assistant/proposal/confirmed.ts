// Matches a person already confirmed. They are shown as matched, never proposed again.
import type { MatchClass } from '@prisma/client';
import type { TenantPrisma } from '../../prisma/tenant-prisma';
import { isoDate } from '../../reconciliation/match-store';
import type { AssistantProposal } from '../assistant.types';

export interface ConfirmedMatch {
  bankTransactionId: string;
  matchClass: MatchClass;
  score: number;
  date: string;
}

/** The latest confirmed match of each of the invoices that has one. */
export async function loadConfirmedMatches(
  db: ReturnType<TenantPrisma['forOrg']>,
  invoiceIds: string[],
): Promise<Map<string, ConfirmedMatch>> {
  const rows = await db.reconciliationMatch.findMany({
    where: {
      status: 'CONFIRMED',
      payment: {
        allocations: {
          some: { invoiceId: { in: invoiceIds }, reversedAt: null },
        },
      },
    },
    orderBy: [{ decidedAt: 'desc' }, { id: 'asc' }],
    select: {
      bankTransactionId: true,
      matchClass: true,
      score: true,
      bankTransaction: { select: { txnDate: true } },
      payment: {
        select: {
          allocations: {
            where: { reversedAt: null },
            select: { invoiceId: true },
          },
        },
      },
    },
  });
  const found = new Map<string, ConfirmedMatch>();
  for (const row of rows) {
    for (const { invoiceId } of row.payment?.allocations ?? []) {
      if (!invoiceIds.includes(invoiceId) || found.has(invoiceId)) continue;
      found.set(invoiceId, {
        bankTransactionId: row.bankTransactionId,
        matchClass: row.matchClass,
        score: Number(row.score),
        date: isoDate(row.bankTransaction.txnDate),
      });
    }
  }
  return found;
}

export function alreadyMatched(
  match: ConfirmedMatch,
  paymentStatus: string,
): AssistantProposal {
  const subject = paymentStatus === 'PAID' ? 'Already' : 'Partly paid; already';
  return {
    matchClass: match.matchClass,
    bankTransactionId: match.bankTransactionId,
    score: match.score,
    ambiguous: false,
    note: `${subject} matched to the bank debit of ${match.date}`,
    reasons: [],
    confirmed: true,
  };
}
