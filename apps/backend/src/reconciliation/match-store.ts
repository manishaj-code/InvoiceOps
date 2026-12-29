// Reads and derived state shared by the reconciliation services. A transaction's
// `reconState` is a cache of its match rows and is written only from here.
import { Prisma, TxnReconState } from '@prisma/client';
import { Money } from '../common/money/money';
import type { OrgTransaction } from '../prisma/tenant-prisma';
import type { MatchPayment, MatchTxn } from './matching/score';

export const MATCH_PAYMENT_INCLUDE = {
  vendor: { select: { name: true } },
  allocations: {
    where: { reversedAt: null },
    select: { invoice: { select: { invoiceNumber: true } } },
  },
  matches: { where: { status: 'CONFIRMED' }, select: { matchedAmount: true } },
} satisfies Prisma.PaymentInclude;

export type MatchPaymentRow = Prisma.PaymentGetPayload<{
  include: typeof MATCH_PAYMENT_INCLUDE;
}>;

export const isoDate = (value: Date) => value.toISOString().slice(0, 10);

export function sumMatched(
  matches: { matchedAmount: { toFixed(): string } | null }[],
): Money {
  return matches.reduce(
    (sum, match) =>
      match.matchedAmount
        ? sum.add(Money.fromDecimal(match.matchedAmount))
        : sum,
    Money.zero(),
  );
}

export const isOutgoing = (txn: { signedAmount: { toFixed(): string } }) =>
  Money.fromDecimal(txn.signedAmount).cmp(Money.zero()) < 0;

/** The size of the movement, without its direction. */
export function absoluteAmount(txn: {
  signedAmount: { toFixed(): string };
}): Money {
  const signed = Money.fromDecimal(txn.signedAmount);
  return isOutgoing(txn) ? Money.zero().sub(signed) : signed;
}

export function toMatchTxn(
  txn: {
    id: string;
    txnDate: Date;
    currency: string;
    description: string | null;
    reference: string | null;
  },
  amount: Money,
): MatchTxn {
  return {
    id: txn.id,
    date: isoDate(txn.txnDate),
    amount,
    currency: txn.currency,
    description: txn.description ?? '',
    reference: txn.reference ?? '',
  };
}

export function toMatchPayment(row: MatchPaymentRow): MatchPayment {
  return {
    id: row.id,
    paymentNumber: row.paymentNumber,
    date: isoDate(row.paymentDate),
    remaining: Money.fromDecimal(row.amount).sub(sumMatched(row.matches)),
    currency: row.currency,
    references: [row.reference, row.bankTxnRef].filter((v): v is string =>
      Boolean(v),
    ),
    invoiceNumbers: row.allocations
      .map((allocation) => allocation.invoice.invoiceNumber)
      .filter((v): v is string => Boolean(v)),
    vendorName: row.vendor?.name ?? null,
  };
}

/** Call inside the transaction that changed any match of these transactions. */
export async function refreshTxnStates(
  tx: OrgTransaction,
  ids: string[],
): Promise<void> {
  if (!ids.length) return;
  const rows = await tx.bankTransaction.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      signedAmount: true,
      reconState: true,
      matches: {
        where: { status: { in: ['SUGGESTED', 'CONFIRMED'] } },
        select: { status: true, matchedAmount: true },
      },
    },
  });
  const changes = new Map<TxnReconState, string[]>();
  for (const row of rows) {
    const confirmed = sumMatched(
      row.matches.filter((m) => m.status === 'CONFIRMED'),
    );
    let state: TxnReconState = TxnReconState.UNMATCHED;
    if (confirmed.cmp(Money.zero()) > 0) {
      state =
        confirmed.cmp(absoluteAmount(row)) >= 0
          ? TxnReconState.MATCHED
          : TxnReconState.PARTIALLY_MATCHED;
    } else if (row.matches.some((m) => m.status === 'SUGGESTED')) {
      state = TxnReconState.SUGGESTED;
    }
    if (state !== row.reconState) {
      changes.set(state, [...(changes.get(state) ?? []), row.id]);
    }
  }
  for (const [reconState, changed] of changes) {
    await tx.bankTransaction.updateMany({
      where: { id: { in: changed } },
      data: { reconState },
    });
  }
}
