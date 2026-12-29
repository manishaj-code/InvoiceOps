// Loads one statement and works out what can be done with each of its rows. Read-only and
// org-scoped. Cards and confirmations are built from the same rows, so they agree.
import { Injectable } from '@nestjs/common';
import { Money } from '../../common/money/money';
import { computePaymentStatus } from '../../payments/payment-status';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { isoDate, sumMatched } from '../../reconciliation/match-store';
import {
  statementNotFound,
  transactionNotFound,
} from '../../reconciliation/reconciliation.errors';
import {
  transactionView,
  TXN_INCLUDE,
} from '../../reconciliation/reconciliation.views';
import type { StatementSummaryView, TransactionCardRow } from './recon.types';
import {
  exactPairs,
  toCardRow,
  type TxnView,
  type OpenPayment,
  type PayableOption,
} from './transaction-options';

// Far above what one organization has open in this product's scope; bounds the query.
const MAX_CANDIDATES = 500;

export interface StatementRows {
  summary: StatementSummaryView;
  rows: TransactionCardRow[];
  /** Matching runs so far; a new one makes earlier confirmations stale. */
  runs: number;
  /** What the rows were worked out from, for the comparison and split checks. */
  views: TxnView[];
  payments: OpenPayment[];
  toleranceDays: number;
}

@Injectable()
export class ReconDataService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
  ) {}

  /** The statement imported last, for a question asked without an upload. */
  async latestStatementId(organizationId: string): Promise<string | null> {
    const row = await this.tenant
      .forOrg(organizationId)
      .bankStatement.findFirst({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      });
    return row?.id ?? null;
  }

  async load(
    organizationId: string,
    statementId: string,
  ): Promise<StatementRows> {
    const db = this.tenant.forOrg(organizationId);
    const statement = await db.bankStatement.findFirst({
      where: { id: statementId },
    });
    if (!statement) throw statementNotFound();
    const [transactions, runs, organization] = await Promise.all([
      db.bankTransaction.findMany({
        where: { statementId },
        include: TXN_INCLUDE,
        orderBy: [{ txnDate: 'asc' }, { rowNumber: 'asc' }],
      }),
      db.reconciliation.count({ where: { statementId } }),
      this.prisma.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { dateToleranceDays: true },
      }),
    ]);
    const currencies = [...new Set(transactions.map((t) => t.currency))];
    const [payables, payments] = await Promise.all([
      this.payables(organizationId, currencies),
      this.payments(organizationId, currencies),
    ]);
    const views = transactions.map(transactionView);
    const rows = views.map((view) =>
      toCardRow(view, payables, payments, organization.dateToleranceDays),
    );
    const count = (state: string) =>
      rows.filter((row) => !row.isCredit && row.reconState === state).length;
    return {
      summary: {
        statementId,
        fileName: statement.fileName,
        transactions: rows.length,
        matched: count('MATCHED'),
        partiallyMatched: count('PARTIALLY_MATCHED'),
        suggested: count('SUGGESTED'),
        unmatched: count('UNMATCHED'),
        credits: rows.filter((row) => row.isCredit).length,
        exactSuggestions: exactPairs(rows).length,
      },
      rows,
      runs,
      views,
      payments,
      toleranceDays: organization.dateToleranceDays,
    };
  }

  async row(
    organizationId: string,
    statementId: string,
    transactionId: string,
  ): Promise<TransactionCardRow> {
    const { rows } = await this.load(organizationId, statementId);
    const found = rows.find((row) => row.transactionId === transactionId);
    if (!found) throw transactionNotFound();
    return found;
  }

  private async payables(
    organizationId: string,
    currencies: string[],
  ): Promise<PayableOption[]> {
    const rows = await this.tenant.forOrg(organizationId).invoice.findMany({
      where: {
        deletedAt: null,
        processingStatus: 'SUCCEEDED',
        approvalStatus: 'APPROVED',
        paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] },
        currency: { in: currencies },
        vendorId: { not: null },
        totalAmount: { not: null },
      },
      include: {
        vendor: { select: { name: true } },
        adjustments: { select: { amount: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: MAX_CANDIDATES,
    });
    return rows.flatMap((row) => {
      const { outstanding } = computePaymentStatus(
        Money.fromDecimal(row.totalAmount!),
        Money.fromDecimal(row.allocatedAmount),
        row.adjustments.map((a) => Money.fromDecimal(a.amount)),
      );
      if (!outstanding || outstanding.cmp(Money.zero()) <= 0) return [];
      return [
        {
          id: row.id,
          invoiceNumber: row.invoiceNumber,
          vendorId: row.vendorId!,
          vendorName: row.vendor?.name ?? null,
          currency: row.currency!,
          outstanding,
          dates: [row.dueDate, row.invoiceDate].flatMap((d) =>
            d ? [isoDate(d)] : [],
          ),
        },
      ];
    });
  }

  private async payments(
    organizationId: string,
    currencies: string[],
  ): Promise<OpenPayment[]> {
    const rows = await this.tenant.forOrg(organizationId).payment.findMany({
      where: { status: 'RECORDED', currency: { in: currencies } },
      include: {
        vendor: { select: { name: true } },
        allocations: {
          where: { reversedAt: null },
          select: {
            amount: true,
            invoice: { select: { id: true, invoiceNumber: true } },
          },
        },
        matches: {
          where: { status: 'CONFIRMED' },
          select: { matchedAmount: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: MAX_CANDIDATES,
    });
    return rows.map((row) => {
      const amount = Money.fromDecimal(row.amount);
      return {
        id: row.id,
        paymentNumber: row.paymentNumber,
        vendorId: row.vendorId,
        currency: row.currency,
        vendorName: row.vendor?.name ?? null,
        invoices: row.allocations.map((allocation) => allocation.invoice),
        unmatched: amount.sub(sumMatched(row.matches)),
        unallocated: row.allocations.reduce(
          (left, a) => left.sub(Money.fromDecimal(a.amount)),
          amount,
        ),
      };
    });
  }
}
