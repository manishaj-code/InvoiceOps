// Loads what the investigator reads. Takes the client or transaction to read with,
// so confirming rebuilds the answer inside its own transaction.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Env } from '../common/config/env';
import { Money } from '../common/money/money';
import { computePaymentStatus } from '../payments/payment-status';
import type { OrgTransaction } from '../prisma/tenant-prisma';
import {
  absoluteAmount,
  isoDate,
  MATCH_PAYMENT_INCLUDE,
  sumMatched,
  toMatchPayment,
  toMatchTxn,
} from '../reconciliation/match-store';
import { MAX_INVOICES_PER_PAYMENT } from './investigator.config';
import { investigate } from './investigate';
import type { Investigation, OpenInvoice } from './investigator.types';

export const ROW_INCLUDE = {
  matches: true,
} satisfies Prisma.BankTransactionInclude;

export type BankRow = Prisma.BankTransactionGetPayload<{
  include: typeof ROW_INCLUDE;
}>;

export const openAmount = (row: BankRow) =>
  absoluteAmount(row).sub(
    sumMatched(row.matches.filter((m) => m.status === 'CONFIRMED')),
  );

@Injectable()
export class InvestigatorDataService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  ruleNames(): string[] {
    return this.rules().map((rule) => rule.name);
  }

  /** `rows` are outgoing and still have an open amount. */
  async investigate(
    db: OrgTransaction,
    rows: BankRow[],
    toleranceDays: number,
  ): Promise<Investigation[]> {
    if (!rows.length) return [];
    const currencies = [...new Set(rows.map((row) => row.currency))];
    // One after the other: a transaction has a single connection.
    const invoices = await this.openInvoices(db, currencies);
    const payments = (
      await db.payment.findMany({
        where: { status: 'RECORDED', currency: { in: currencies } },
        include: MATCH_PAYMENT_INCLUDE,
        orderBy: { paymentNumber: 'asc' },
      })
    )
      .map(toMatchPayment)
      .filter((payment) => payment.remaining.cmp(Money.zero()) > 0);
    const confirmed = await db.reconciliationMatch.findMany({
      where: {
        status: 'CONFIRMED',
        matchedAmount: { in: rows.map((row) => openAmount(row).toString()) },
      },
      select: {
        matchedAmount: true,
        bankTransaction: { select: { txnDate: true, currency: true } },
        payment: {
          select: {
            paymentNumber: true,
            vendorId: true,
            vendor: { select: { name: true } },
          },
        },
      },
      orderBy: { decidedAt: 'desc' },
    });
    const earlier = confirmed.flatMap((match) =>
      match.payment && match.matchedAmount
        ? [
            {
              paymentNumber: match.payment.paymentNumber,
              vendorId: match.payment.vendorId,
              vendorName: match.payment.vendor?.name ?? null,
              amount: Money.fromDecimal(match.matchedAmount),
              currency: match.bankTransaction.currency,
              bankDate: isoDate(match.bankTransaction.txnDate),
            },
          ]
        : [],
    );

    return rows.map((row) =>
      investigate({
        txn: toMatchTxn(row, openAmount(row)),
        invoices,
        payments,
        rejectedPaymentIds: new Set(
          row.matches.flatMap((m) =>
            m.status === 'REJECTED' && m.paymentId ? [m.paymentId] : [],
          ),
        ),
        earlier,
        rules: this.rules(),
        limits: {
          maxInvoices: MAX_INVOICES_PER_PAYMENT,
          maxVendorInvoices: this.config.get(
            'INVESTIGATOR_MAX_VENDOR_INVOICES',
            { infer: true },
          ),
          timeLimitMs: this.config.get('INVESTIGATOR_TIME_LIMIT_MS', {
            infer: true,
          }),
        },
        toleranceDays,
      }),
    );
  }

  private rules() {
    return this.config.get('INVESTIGATOR_DEDUCTION_RULES', { infer: true });
  }

  /** Approved invoices with something still to pay. */
  private async openInvoices(
    db: OrgTransaction,
    currencies: string[],
  ): Promise<OpenInvoice[]> {
    const rows = await db.invoice.findMany({
      where: {
        deletedAt: null,
        processingStatus: 'SUCCEEDED',
        approvalStatus: 'APPROVED',
        paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] },
        currency: { in: currencies },
        totalAmount: { not: null },
        vendor: { deletedAt: null, mergedIntoId: null },
      },
      include: {
        vendor: { select: { id: true, name: true } },
        allocations: { where: { reversedAt: null }, select: { amount: true } },
        adjustments: { select: { amount: true } },
      },
    });
    return rows.flatMap((row) => {
      const total = Money.fromDecimal(row.totalAmount!);
      const sum = (items: { amount: { toFixed(): string } }[]) =>
        items.reduce(
          (acc, item) => acc.add(Money.fromDecimal(item.amount)),
          Money.zero(),
        );
      const { outstanding } = computePaymentStatus(
        total,
        sum(row.allocations),
        [sum(row.adjustments)],
      );
      if (!outstanding || outstanding.cmp(Money.zero()) <= 0) return [];
      const beforeTax = row.taxableAmount ?? row.subtotal;
      return [
        {
          id: row.id,
          number: row.invoiceNumber,
          vendorId: row.vendor!.id,
          vendorName: row.vendor!.name,
          currency: row.currency!,
          total,
          beforeTax: beforeTax ? Money.fromDecimal(beforeTax) : null,
          outstanding,
          invoiceDate: row.invoiceDate ? isoDate(row.invoiceDate) : null,
        },
      ];
    });
  }
}
