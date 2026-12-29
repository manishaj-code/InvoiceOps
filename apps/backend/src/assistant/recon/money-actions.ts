// Actions that apply money to invoices: record a payment from a bank row, or allocate the
// unallocated money of a matched payment. Each takes one invoice or a split across several.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import { Money } from '../../common/money/money';
import { AllocationService } from '../../payments/allocation.service';
import { TransactionPaymentService } from '../../reconciliation/transaction-payment.service';
import {
  rowDetails,
  unavailable,
  type BuiltAction,
  type ReconTarget,
} from './built-action';
import {
  cannotRecord,
  InvoicePositions,
  numberOf,
  type InvoicePosition,
} from './invoice-position';
import type { StatementRows } from './recon-data.service';
import { MAX_SPLIT, splitAcross, type SplitLine } from './split';
import { positive } from './transaction-options';
import type { TransactionCardRow } from './recon.types';

const idsOf = ({ invoiceIds, invoiceId }: ReconTarget): string[] =>
  invoiceIds ?? (invoiceId ? [invoiceId] : []);

function lineDetails(lines: SplitLine[], currency: string) {
  return lines.map(({ invoice, amount }) => ({
    label: `To ${numberOf(invoice)}`,
    value: `${amount.toString()} of ${invoice.outstanding!.toString()} ${currency} outstanding`,
  }));
}

const shortfall = (lines: SplitLine[], currency: string) =>
  lines
    .filter(({ invoice, amount }) => !amount.eq(invoice.outstanding!))
    .map(
      ({ invoice, amount }) =>
        `${numberOf(invoice)} stays partly paid: ${invoice.outstanding!.sub(amount).toString()} ${currency} will remain outstanding.`,
    );

const stateOf = (lines: SplitLine[]) =>
  lines.map(({ invoice, amount }) => [
    invoice.id,
    invoice.outstanding!.toString(),
    amount.toString(),
  ]);

@Injectable()
export class MoneyActions {
  constructor(
    private readonly positions: InvoicePositions,
    private readonly payments: TransactionPaymentService,
    private readonly allocations: AllocationService,
  ) {}

  async record(
    user: AuthUser,
    statement: StatementRows,
    row: TransactionCardRow,
    target: ReconTarget,
  ): Promise<BuiltAction> {
    const view = statement.views.find((v) => v.id === row.transactionId)!;
    const blocked = cannotRecord(view, statement.payments);
    if (blocked) throw new AppException('CONFLICT', blocked);
    const invoices = await this.invoices(user, target);
    const vendorId = invoices[0].vendorId;
    if (!vendorId) {
      throw new AppException(
        'INVOICE_NOT_PAYABLE',
        `${numberOf(invoices[0])} has no vendor, so no payment can be recorded for it`,
      );
    }
    const { lines, leftover } = splitAcross(
      Money.parse(row.unmatchedAmount),
      row.currency,
      invoices,
    );
    const money = (value: string) => `${value} ${row.currency}`;
    return {
      view: {
        title:
          lines.length > 1 ? 'Record payment and split it' : 'Record payment',
        details: [
          ...rowDetails(row),
          { label: 'Vendor', value: invoices[0].vendorName ?? '' },
          { label: 'Payment amount', value: money(row.unmatchedAmount) },
          ...lineDetails(lines, row.currency),
        ],
        effect:
          'Records a payment dated as the bank row, allocates it as listed and matches the row. It moves no money.',
        warnings: [
          ...(positive(leftover)
            ? [
                `Overpayment: the bank row is ${money(leftover.toString())} more than what is owed. That part stays unallocated and is not booked as an overpayment credit.`,
              ]
            : []),
          ...shortfall(lines, row.currency),
          ...this.alreadyPaidBy(statement, invoices),
        ],
        reasonRequired: false,
      },
      state: [row.reconState, row.unmatchedAmount, stateOf(lines)],
      execute: (key, _reason, context) =>
        this.payments.record(
          user,
          row.transactionId,
          {
            vendorId,
            allocations: lines.map(({ invoice, amount }) => ({
              invoiceId: invoice.id,
              amount: amount.toString(),
            })),
          },
          key,
          context,
        ),
    };
  }

  async allocate(
    user: AuthUser,
    statement: StatementRows,
    row: TransactionCardRow,
    target: ReconTarget,
  ): Promise<BuiltAction> {
    // Only money of a payment that is confirmed against this very row.
    const payment = statement.payments.find(
      (p) =>
        p.id === target.paymentId &&
        row.matched.some((m) => m.paymentId === p.id),
    );
    if (!payment || !positive(payment.unallocated)) throw unavailable();
    const invoices = await this.invoices(user, target);
    if (invoices.some((invoice) => invoice.vendorId !== payment.vendorId)) {
      throw new AppException(
        'INVOICE_NOT_PAYABLE',
        `${payment.paymentNumber} is for another vendor`,
      );
    }
    const { lines, leftover } = splitAcross(
      payment.unallocated,
      payment.currency,
      invoices,
    );
    return {
      view: {
        title: 'Allocate payment',
        details: [
          ...rowDetails(row),
          { label: 'Payment', value: payment.paymentNumber },
          {
            label: 'Unallocated money',
            value: `${payment.unallocated.toString()} ${payment.currency}`,
          },
          ...lineDetails(lines, payment.currency),
        ],
        effect:
          'Applies unallocated money of the recorded payment as listed. No new payment is created.',
        warnings: [
          ...(positive(leftover)
            ? [
                `${leftover.toString()} ${payment.currency} of the payment stays unallocated.`,
              ]
            : []),
          ...shortfall(lines, payment.currency),
        ],
        reasonRequired: false,
      },
      state: [row.reconState, payment.unallocated.toString(), stateOf(lines)],
      execute: (key, _reason, context) =>
        this.allocations.allocate(
          user,
          payment.id,
          {
            allocations: lines.map(({ invoice, amount }) => ({
              invoiceId: invoice.id,
              amount: amount.toString(),
            })),
          },
          key,
          context,
        ),
    };
  }

  private async invoices(
    user: AuthUser,
    target: ReconTarget,
  ): Promise<InvoicePosition[]> {
    const ids = [...new Set(idsOf(target))];
    if (ids.length === 0 || ids.length > MAX_SPLIT) {
      throw new AppException(
        'VALIDATION_FAILED',
        `Name between 1 and ${MAX_SPLIT} invoices`,
      );
    }
    const invoices = await this.positions.load(user.organizationId, ids);
    if (invoices.length !== ids.length) {
      throw new AppException('NOT_FOUND', 'Invoice not found');
    }
    return invoices;
  }

  /** A payment already applied to the invoice and not on the bank may be this very row. */
  private alreadyPaidBy(
    statement: StatementRows,
    invoices: InvoicePosition[],
  ): string[] {
    const ids = new Set(invoices.map((invoice) => invoice.id));
    return statement.payments
      .filter(
        (p) => positive(p.unmatched) && p.invoices.some((i) => ids.has(i.id)),
      )
      .map(
        (p) =>
          `${p.paymentNumber} of ${p.unmatched.toString()} ${p.currency} is already applied to this invoice and is not matched to the bank. Check that this row is not that payment.`,
      );
  }
}
