// Investigating reads and saves nothing. Confirming rebuilds the answer on the
// server and writes payment, allocations, adjustments and match in one transaction.
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import { CAPABILITIES } from '../common/permissions';
import { InvoicePaymentsService } from '../payments/invoice-payments.service';
import { loadSettlement } from '../payments/invoice-settlement';
import { PaymentService } from '../payments/payment.service';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import { MatchDecisionService } from '../reconciliation/match-decision.service';
import { isoDate, isOutgoing } from '../reconciliation/match-store';
import {
  statementNotFound,
  transactionNotFound,
} from '../reconciliation/reconciliation.errors';
import {
  BankRow,
  InvestigatorDataService,
  openAmount,
  ROW_INCLUDE,
} from './investigator-data.service';
import { MAX_ROWS_PER_REQUEST } from './investigator.config';
import type { Proposal } from './investigator.types';

const ACTION = 'investigation.confirmed';

const changed = () =>
  new AppException(
    'CONFLICT',
    'The records have changed since this answer was shown. Investigate again',
  );

export interface Confirmed {
  paymentId: string;
  matchId: string;
}

@Injectable()
export class InvestigatorService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly data: InvestigatorDataService,
    private readonly locks: RowLocks,
    private readonly payments: PaymentService,
    private readonly invoices: InvoicePaymentsService,
    private readonly decisions: MatchDecisionService,
    private readonly audit: AuditService,
  ) {}

  /** The statement's unmatched money-out rows, or the one asked for. */
  async investigate(
    organizationId: string,
    statementId: string,
    transactionId?: string,
  ) {
    const db = this.tenant.forOrg(organizationId);
    const statement = await db.bankStatement.findFirst({
      where: { id: statementId },
    });
    if (!statement) throw statementNotFound();
    const where = {
      statementId,
      signedAmount: { lt: 0 },
      reconState: { not: 'MATCHED' as const },
      ...(transactionId && { id: transactionId }),
    };
    const total = await db.bankTransaction.count({ where });
    if (transactionId && !total) {
      throw new AppException(
        'NOT_FOUND',
        'No unmatched money-out row with this id in the statement',
      );
    }
    const rows = await db.bankTransaction.findMany({
      where,
      include: ROW_INCLUDE,
      orderBy: { rowNumber: 'asc' },
      take: MAX_ROWS_PER_REQUEST,
    });
    const tolerance = await this.decisions.tolerance(organizationId);
    return {
      rows: await this.data.investigate(
        db,
        rows.filter((row) => openAmount(row).cmp(Money.zero()) > 0),
        tolerance,
      ),
      totalRows: total,
      truncated: total > rows.length,
      deductionRules: this.data.ruleNames(),
    };
  }

  async confirm(
    user: AuthUser,
    transactionId: string,
    proposalId: string,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ): Promise<Confirmed> {
    const { organizationId, userId } = user;
    const tolerance = await this.decisions.tolerance(organizationId);
    return this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      await this.locks.bankTransactions(tx, organizationId, [transactionId]);
      const row = await tx.bankTransaction.findFirst({
        where: { id: transactionId },
        include: ROW_INCLUDE,
      });
      if (!row) throw transactionNotFound();
      if (idempotencyKey) {
        const earlier = await this.replayed(
          tx,
          idempotencyKey,
          transactionId,
          proposalId,
        );
        if (earlier) return earlier;
      }
      const proposal = await this.current(tx, row, proposalId, tolerance);
      const deducts =
        Money.parse(proposal.deductionTotal).cmp(Money.zero()) > 0;
      if (deducts && !CAPABILITIES['adjustment.write'].includes(user.role)) {
        throw new AppException(
          'FORBIDDEN',
          'This answer books a deduction, which needs an Admin',
        );
      }

      const paymentId =
        proposal.paymentId ??
        (await this.payments.createWithin(
          tx,
          user,
          {
            vendorId: proposal.vendorId!,
            paymentDate: isoDate(row.txnDate),
            amount: proposal.amount,
            currency: row.currency,
            reference: row.reference?.slice(0, 100) || undefined,
            bankTxnRef:
              (row.externalTxnId ?? row.reference)?.slice(0, 100) || undefined,
            allocations: proposal.lines.map((line) => ({
              invoiceId: line.invoiceId,
              amount: line.pay,
            })),
          },
          idempotencyKey,
          context,
        ));
      const matchId = await this.decisions.confirmWithin(
        tx,
        user,
        {
          bankTransactionId: transactionId,
          paymentId,
          amount: proposal.amount,
        },
        tolerance,
        context,
      );
      await this.settle(tx, user, proposal, context);
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: ACTION,
          entityType: 'BankTransaction',
          entityId: transactionId,
          after: {
            proposalId,
            paymentId,
            matchId,
            kind: proposal.kind,
            amount: proposal.amount,
            deductionRule: proposal.deductionRule,
            deductionTotal: proposal.deductionTotal,
            idempotencyKey,
          },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return { paymentId, matchId };
    }, MONEY_TRANSACTION);
  }

  /** The answer as the records stand now; amounts never come from the browser. */
  private async current(
    tx: OrgTransaction,
    row: BankRow,
    proposalId: string,
    tolerance: number,
  ): Promise<Proposal> {
    if (!isOutgoing(row) || openAmount(row).cmp(Money.zero()) <= 0) {
      throw changed();
    }
    const [investigation] = await this.data.investigate(tx, [row], tolerance);
    const proposal = investigation.proposals.find((p) => p.id === proposalId);
    if (!proposal) throw changed();
    return proposal;
  }

  /**
   * Books the deductions, then checks every invoice ends where the person was
   * told it would: a payment made meanwhile rolls everything back.
   */
  private async settle(
    tx: OrgTransaction,
    user: AuthUser,
    proposal: Proposal,
    context: RequestContext,
  ): Promise<void> {
    for (const line of proposal.lines) {
      if (Money.parse(line.deduction).cmp(Money.zero()) > 0) {
        await this.invoices.adjustWithin(
          tx,
          user,
          line.invoiceId,
          { amount: line.deduction, reason: proposal.deductionRule! },
          context,
        );
      }
      const invoice = await tx.invoice.findFirstOrThrow({
        where: { id: line.invoiceId },
        select: { totalAmount: true },
      });
      const { outstanding } = await loadSettlement(
        tx,
        line.invoiceId,
        invoice.totalAmount,
      );
      if (!outstanding?.eq(Money.parse(line.remaining))) throw changed();
    }
  }

  /** The audit entry of the first confirmation is the record of its key. */
  private async replayed(
    tx: OrgTransaction,
    key: string,
    transactionId: string,
    proposalId: string,
  ): Promise<Confirmed | null> {
    const entry = await tx.auditLog.findFirst({
      where: {
        action: ACTION,
        after: { path: ['idempotencyKey'], equals: key },
      },
    });
    const used =
      entry ??
      (await tx.payment.findFirst({
        where: { idempotencyKey: key },
        select: { id: true },
      }));
    if (!used) return null;
    const after = entry?.after as Record<string, string> | undefined;
    if (
      !after ||
      entry!.entityId !== transactionId ||
      after.proposalId !== proposalId
    ) {
      throw new AppException(
        'CONFLICT',
        'This Idempotency-Key was already used for a different request',
      );
    }
    return { paymentId: after.paymentId, matchId: after.matchId };
  }
}
