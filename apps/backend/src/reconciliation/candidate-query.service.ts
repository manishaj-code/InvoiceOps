// Payments a person can match a bank row to by hand, closest first, each with the
// same score and reasons the engine uses. Read-only: nothing is suggested or stored.
import { Injectable } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';
import { Money } from '../common/money/money';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  absoluteAmount,
  isOutgoing,
  MATCH_PAYMENT_INCLUDE,
  sumMatched,
  toMatchPayment,
  toMatchTxn,
} from './match-store';
import { matchTolerance } from './match-helpers';
import { dayDifference, scoreCandidate } from './matching/score';
import { transactionNotFound } from './reconciliation.errors';

export const MAX_CANDIDATES = 20;

@Injectable()
export class CandidateQueryService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
  ) {}

  async list(organizationId: string, transactionId: string, q?: string) {
    const db = this.tenant.forOrg(organizationId);
    const txn = await db.bankTransaction.findFirst({
      where: { id: transactionId },
      include: { matches: true },
    });
    if (!txn) throw transactionNotFound();
    if (!isOutgoing(txn)) {
      throw new AppException(
        'VALIDATION_FAILED',
        'Money received cannot be matched to a vendor payment',
      );
    }
    const open = absoluteAmount(txn).sub(
      sumMatched(txn.matches.filter((m) => m.status === 'CONFIRMED')),
    );
    if (open.cmp(Money.zero()) <= 0) return [];

    const tolerance = await matchTolerance(this.prisma, organizationId);
    const contains = q ? { contains: q, mode: 'insensitive' as const } : null;
    const payments = await db.payment.findMany({
      where: {
        status: 'RECORDED',
        currency: txn.currency,
        matches: { none: { bankTransactionId: txn.id, status: 'CONFIRMED' } },
        ...(contains && {
          OR: [
            { paymentNumber: contains },
            { reference: contains },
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
        }),
      },
      include: MATCH_PAYMENT_INCLUDE,
    });

    const bank = toMatchTxn(txn, open);
    return payments
      .flatMap((payment) => {
        const candidate = toMatchPayment(payment);
        if (candidate.remaining.cmp(Money.zero()) <= 0) return [];
        const scored = scoreCandidate(bank, candidate, tolerance);
        const gap = open.sub(candidate.remaining);
        return [
          {
            paymentId: payment.id,
            paymentNumber: payment.paymentNumber,
            vendorName: candidate.vendorName,
            paymentDate: candidate.date,
            reference: payment.reference,
            invoiceNumbers: candidate.invoiceNumbers,
            amount: Money.fromDecimal(payment.amount).toString(),
            unmatchedAmount: candidate.remaining.toString(),
            /** Bank open amount less payment open amount. */
            difference: gap.toString(),
            /** What matching would link: the smaller side. */
            matchable: (gap.cmp(Money.zero()) < 0
              ? open
              : candidate.remaining
            ).toString(),
            dayGap: dayDifference(bank.date, candidate.date),
            score: scored.score.toFixed(2),
            reasons: scored.reasons,
            rejected: txn.matches.some(
              (m) => m.status === 'REJECTED' && m.paymentId === payment.id,
            ),
          },
        ];
      })
      .sort(
        (a, b) =>
          Number(a.rejected) - Number(b.rejected) ||
          Number(b.score) - Number(a.score) ||
          a.dayGap - b.dayGap ||
          a.paymentNumber.localeCompare(b.paymentNumber),
      )
      .slice(0, MAX_CANDIDATES);
  }
}
