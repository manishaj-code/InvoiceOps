// API shapes of statements, bank rows and their matches. Money is a string.
import { Prisma } from '@prisma/client';
import { Money } from '../common/money/money';
import {
  isoDate,
  isOutgoing,
  MATCH_PAYMENT_INCLUDE,
  sumMatched,
} from './match-store';
import { CLASS_RANK } from './matching/suggest';

export const TXN_INCLUDE = {
  matches: {
    include: {
      payment: {
        include: {
          ...MATCH_PAYMENT_INCLUDE,
          allocations: {
            where: { reversedAt: null },
            select: {
              amount: true,
              invoice: {
                select: {
                  id: true,
                  invoiceNumber: true,
                  invoiceDate: true,
                  dueDate: true,
                  totalAmount: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.BankTransactionInclude;

type TxnRow = Prisma.BankTransactionGetPayload<{ include: typeof TXN_INCLUDE }>;
type MatchRow = TxnRow['matches'][number];

const money = (value: { toFixed(): string } | null) =>
  value ? Money.fromDecimal(value).toString() : null;

export function statementView(row: {
  id: string;
  fileName: string;
  source: 'CSV' | 'MANUAL';
  accountLabel: string | null;
  currency: string | null;
  rowCount: number;
  importedRows: number;
  skippedRows: number;
  createdAt: Date;
}) {
  return {
    id: row.id,
    fileName: row.fileName,
    source: row.source,
    accountLabel: row.accountLabel,
    currency: row.currency,
    rowCount: row.rowCount,
    importedRows: row.importedRows,
    skippedRows: row.skippedRows,
    importedAt: row.createdAt.toISOString(),
  };
}

type Allocation = NonNullable<MatchRow['payment']>['allocations'][number];

/** One row per invoice: an overpayment is stored as a second allocation. */
function invoiceViews(allocations: Allocation[]) {
  const byId = new Map<string, Allocation[]>();
  for (const allocation of allocations) {
    const list = byId.get(allocation.invoice.id) ?? [];
    byId.set(allocation.invoice.id, [...list, allocation]);
  }
  return [...byId.values()].map((list) => {
    const { invoice } = list[0];
    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: invoice.invoiceDate && isoDate(invoice.invoiceDate),
      dueDate: invoice.dueDate && isoDate(invoice.dueDate),
      totalAmount: money(invoice.totalAmount),
      allocatedAmount: list
        .reduce((sum, a) => sum.add(Money.fromDecimal(a.amount)), Money.zero())
        .toString(),
    };
  });
}

/** A suggestion whose payment the bank has since used elsewhere. */
function isStale(match: MatchRow): boolean {
  if (match.status !== 'SUGGESTED' || !match.payment || !match.matchedAmount) {
    return false;
  }
  return (
    Money.fromDecimal(match.payment.amount)
      .sub(sumMatched(match.payment.matches))
      .cmp(Money.fromDecimal(match.matchedAmount)) < 0
  );
}

function matchView(match: MatchRow) {
  const payment = match.payment;
  return {
    stale: isStale(match),
    decidedById: match.decidedById,
    reversedById: match.reversedById,
    reversedAt: match.reversedAt?.toISOString() ?? null,
    id: match.id,
    status: match.status,
    matchClass: match.matchClass,
    score: match.score.toFixed(2),
    reasons: match.reasons,
    matchedAmount: money(match.matchedAmount),
    notes: match.notes,
    decidedAt: match.decidedAt?.toISOString() ?? null,
    reversalReason: match.reversalReason,
    payment: payment && {
      id: payment.id,
      paymentNumber: payment.paymentNumber,
      paymentDate: isoDate(payment.paymentDate),
      amount: money(payment.amount)!,
      unmatchedAmount: Money.fromDecimal(payment.amount)
        .sub(sumMatched(payment.matches))
        .toString(),
      reference: payment.reference,
      vendorName: payment.vendor?.name ?? null,
      status: payment.status,
      invoices: invoiceViews(payment.allocations),
    },
  };
}

/** Confirmed first, then suggestions from the strongest, then history. */
const STATUS_ORDER = {
  CONFIRMED: 0,
  SUGGESTED: 1,
  REJECTED: 2,
  REVERSED: 3,
} as const;

export type TransactionView = ReturnType<typeof transactionView>;

export function transactionView(row: TxnRow) {
  // A suggestion for a payment voided since the run can no longer be acted on.
  const matches = row.matches
    .filter((m) => !(m.status === 'SUGGESTED' && m.payment?.status === 'VOID'))
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        CLASS_RANK[a.matchClass] - CLASS_RANK[b.matchClass] ||
        b.score.comparedTo(a.score),
    );
  const matched = sumMatched(
    row.matches.filter((m) => m.status === 'CONFIRMED'),
  );
  const signed = Money.fromDecimal(row.signedAmount);
  const outgoing = isOutgoing(row);
  const size = outgoing ? Money.zero().sub(signed) : signed;
  return {
    id: row.id,
    rowNumber: row.rowNumber,
    txnDate: isoDate(row.txnDate),
    description: row.description,
    reference: row.reference,
    externalTxnId: row.externalTxnId,
    debit: money(row.debit),
    credit: money(row.credit),
    signedAmount: signed.toString(),
    currency: row.currency,
    reconState: row.reconState,
    matchedAmount: matched.toString(),
    unmatchedAmount: (outgoing ? size.sub(matched) : size).toString(),
    /** Money in: a person reviews it; no invoice is ever suggested. */
    creditForReview: !outgoing,
    matches: matches.map(matchView),
  };
}
