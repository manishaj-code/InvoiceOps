// Read-only payment and bank figures: what was paid, what is still unmatched and the match
// rate. A bank row is never counted as a payment of an invoice.
import { Injectable } from '@nestjs/common';
import { PaymentRecordStatus, Prisma } from '@prisma/client';
import { Money } from '../../common/money/money';
import { CurrencyTotals, money } from '../../dashboard/aggregate';
import { bounded, day, TAKE } from '../../reports/definitions/shared';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import type { KpiCard, KpiFigure, KpiRecord } from './kpi.types';
import {
  figure,
  KpiFilter,
  Listed,
  LISTED_RECORDS,
  listed,
  range,
} from './kpi-filter';

export interface PaidAllocation {
  id: string;
  invoiceId: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  paymentNumber: string;
  paymentDate: Date;
  currency: string;
  amount: Money;
}

export const allocationRecord = (row: PaidAllocation): KpiRecord => ({
  kind: 'payment',
  id: row.id,
  invoiceId: row.invoiceId,
  statementId: null,
  title: `${row.paymentNumber} for ${row.invoiceNumber ?? 'an unnumbered invoice'}`,
  subtitle: row.vendorName ?? 'No vendor',
  date: day(row.paymentDate),
  dateLabel: 'paid',
  currency: row.currency,
  amount: row.amount.toString(),
});

/** Allocations summed per currency, with the number of payments they came from. */
export function paidTotals(rows: PaidAllocation[]) {
  const totals = new CurrencyTotals();
  const payments = new Map<string, Set<string>>();
  for (const row of rows) {
    totals.add(row.currency, row.amount);
    const numbers = payments.get(row.currency) ?? new Set<string>();
    payments.set(row.currency, numbers.add(row.paymentNumber));
  }
  return totals.currencies().map((currency) => ({
    currency,
    amount: totals.get(currency),
    count: payments.get(currency)!.size,
  }));
}

/** Allocations as dated entries for a series; a payment is counted at its first allocation only. */
export function paymentEntries(rows: PaidAllocation[]) {
  const counted = new Set<string>();
  return rows.map((row) => {
    const count = counted.has(row.paymentNumber) ? 0 : 1;
    counted.add(row.paymentNumber);
    return {
      date: row.paymentDate,
      currency: row.currency,
      kind: '',
      count,
      amount: row.amount,
    };
  });
}

const ROW_SELECT = {
  id: true,
  statementId: true,
  txnDate: true,
  description: true,
  reference: true,
  currency: true,
  signedAmount: true,
  matches: {
    where: { status: 'CONFIRMED' },
    select: { matchedAmount: true },
  },
} satisfies Prisma.BankTransactionSelect;

type Row = Prisma.BankTransactionGetPayload<{ select: typeof ROW_SELECT }>;

const unmatchedPart = (row: Row): Money =>
  Money.zero()
    .sub(money(row.signedAmount))
    .sub(
      row.matches.reduce(
        (sum, match) => sum.add(money(match.matchedAmount)),
        Money.zero(),
      ),
    );

const rowRecord = (row: Row, amount: Money, state: string): KpiRecord => ({
  kind: 'transaction',
  id: row.id,
  invoiceId: null,
  statementId: row.statementId,
  title: row.description ?? row.reference ?? 'Bank transaction',
  subtitle: state,
  date: day(row.txnDate),
  dateLabel: 'on',
  currency: row.currency,
  amount: amount.toString(),
});

@Injectable()
export class KpiSettlementService {
  constructor(private readonly tenant: TenantPrisma) {}

  /** Recorded, not reversed allocations by payment date (confirmed definition, 14D). */
  async paidAllocations(
    organizationId: string,
    filter: KpiFilter,
  ): Promise<PaidAllocation[]> {
    const rows = await this.tenant
      .forOrg(organizationId)
      .paymentAllocation.findMany({
        where: {
          reversedAt: null,
          payment: {
            status: PaymentRecordStatus.RECORDED,
            paymentDate: range(filter.window),
            currency: filter.currency,
          },
          invoice: {
            deletedAt: null,
            vendorId: filter.vendorId,
            ...(filter.invoiceIds && { id: { in: filter.invoiceIds } }),
          },
        },
        orderBy: [{ payment: { paymentDate: 'desc' } }, { id: 'asc' }],
        take: TAKE,
        select: {
          id: true,
          amount: true,
          invoiceId: true,
          invoice: {
            select: {
              invoiceNumber: true,
              vendor: { select: { name: true } },
            },
          },
          payment: {
            select: {
              paymentNumber: true,
              paymentDate: true,
              currency: true,
            },
          },
        },
      });
    return bounded(rows).map((row) => ({
      id: row.id,
      invoiceId: row.invoiceId,
      invoiceNumber: row.invoice.invoiceNumber,
      vendorName: row.invoice.vendor?.name ?? null,
      ...row.payment,
      amount: money(row.amount),
    }));
  }

  /** The unmatched part of money-out rows (confirmed definition, 14D). */
  async pending(
    organizationId: string,
    filter: KpiFilter,
  ): Promise<{ figures: KpiFigure[] } & Listed> {
    const db = this.tenant.forOrg(organizationId);
    const debits = this.debits(filter);
    const [currencies, rows] = await Promise.all([
      db.bankTransaction.groupBy({ by: ['currency'], where: debits }),
      db.bankTransaction.findMany({
        where: { ...debits, reconState: { not: 'MATCHED' } },
        orderBy: [{ txnDate: 'desc' }, { rowNumber: 'asc' }],
        take: TAKE,
        select: ROW_SELECT,
      }),
    ]);
    const open = bounded(rows).flatMap((row) => {
      const unmatched = unmatchedPart(row);
      return unmatched.cmp(Money.zero()) > 0 ? [{ row, unmatched }] : [];
    });
    const totals = new CurrencyTotals();
    for (const { row, unmatched } of open) totals.add(row.currency, unmatched);

    const figures = currencies
      .map((group) => group.currency)
      .sort()
      .map((currency) =>
        figure(
          'Pending reconciliation',
          currency,
          totals.get(currency).toString(),
          open.filter(({ row }) => row.currency === currency).length,
          'transaction',
        ),
      );
    return {
      figures,
      ...listed(open, ({ row, unmatched }) =>
        rowRecord(row, unmatched, 'Unmatched amount'),
      ),
    };
  }

  /** Confirmed outgoing bank rows over all outgoing bank rows. */
  async matchRate(
    organizationId: string,
    filter: KpiFilter,
  ): Promise<{ rate: NonNullable<KpiCard['rate']> } & Listed> {
    const db = this.tenant.forOrg(organizationId);
    const debits = this.debits(filter);
    const [denominator, numerator, rows] = await Promise.all([
      db.bankTransaction.count({ where: debits }),
      db.bankTransaction.count({
        where: { ...debits, matches: { some: { status: 'CONFIRMED' } } },
      }),
      db.bankTransaction.findMany({
        where: debits,
        orderBy: [{ txnDate: 'desc' }, { rowNumber: 'asc' }],
        take: LISTED_RECORDS,
        select: ROW_SELECT,
      }),
    ]);
    const percent =
      denominator === 0
        ? null
        : `${(Math.round((numerator * 1000) / denominator) / 10).toFixed(1)}%`;
    return {
      rate: { numerator, denominator, percent },
      ...listed(
        rows,
        (row) =>
          rowRecord(
            row,
            Money.zero().sub(money(row.signedAmount)),
            row.matches.length > 0 ? 'Confirmed match' : 'No confirmed match',
          ),
        denominator,
      ),
    };
  }

  /** False when the organization never imported a statement: a bank figure is unavailable. */
  async hasStatement(organizationId: string): Promise<boolean> {
    const found = await this.tenant
      .forOrg(organizationId)
      .bankStatement.findFirst({ select: { id: true } });
    return found !== null;
  }

  private debits(filter: KpiFilter): Prisma.BankTransactionWhereInput {
    return {
      signedAmount: { lt: 0 },
      txnDate: range(filter.window),
      statementId: filter.statementId,
      currency: filter.currency,
    };
  }
}
