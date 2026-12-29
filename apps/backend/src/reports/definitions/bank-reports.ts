// Reconciliation position per statement, and money out that is not yet matched.
import { TxnReconState } from '@prisma/client';
import { Money } from '../../common/money/money';
import { absoluteAmount, sumMatched } from '../../reconciliation/match-store';
import type { ReportDefinition } from '../report.types';
import {
  amount,
  bounded,
  count,
  date,
  dateRange,
  day,
  TAKE,
  text,
} from './shared';

const OPEN_STATES = [
  TxnReconState.UNMATCHED,
  TxnReconState.SUGGESTED,
  TxnReconState.PARTIALLY_MATCHED,
];

const reconciliation: ReportDefinition = {
  type: 'reconciliation',
  title: 'Reconciliation summary',
  capability: 'recon.manage',
  dateLabel: 'Transaction date',
  filters: ['from', 'to'],
  columns: [
    text('statement', 'Statement'),
    date('importedOn', 'Imported'),
    text('currency', 'Currency'),
    count('transactions', 'Transactions'),
    count('outgoing', 'Outgoing'),
    count('matched', 'Matched'),
    count('partiallyMatched', 'Partially matched'),
    count('suggested', 'Suggested'),
    count('unmatched', 'Unmatched'),
    count('credits', 'Credits'),
    amount('outgoingAmount', 'Outgoing amount'),
  ],
  async load(db, filters) {
    const where = { txnDate: dateRange(filters) };
    const by = ['statementId', 'currency', 'reconState'] as const;
    const [outgoing, credits, statements] = await Promise.all([
      db.bankTransaction.groupBy({
        by: [...by],
        where: { ...where, signedAmount: { lt: 0 } },
        _count: { _all: true },
        _sum: { signedAmount: true },
      }),
      db.bankTransaction.groupBy({
        by: [...by],
        where: { ...where, signedAmount: { gte: 0 } },
        _count: { _all: true },
      }),
      db.bankStatement.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: { id: true, fileName: true, createdAt: true },
      }),
    ]);
    return statements.flatMap((statement) => {
      const out = outgoing.filter((g) => g.statementId === statement.id);
      const into = credits.filter((g) => g.statementId === statement.id);
      const currencies = new Set([...out, ...into].map((g) => g.currency));
      return [...currencies].sort().map((currency) => {
        const debits = out.filter((g) => g.currency === currency);
        const state = (value: TxnReconState) =>
          debits.find((g) => g.reconState === value)?._count._all ?? 0;
        const creditCount = into
          .filter((g) => g.currency === currency)
          .reduce((sum, g) => sum + g._count._all, 0);
        const debitCount = debits.reduce((sum, g) => sum + g._count._all, 0);
        const spent = debits.reduce(
          (sum, g) =>
            g._sum.signedAmount
              ? sum.sub(Money.fromDecimal(g._sum.signedAmount))
              : sum,
          Money.zero(),
        );
        return {
          id: statement.id,
          statement: statement.fileName,
          importedOn: day(statement.createdAt),
          currency,
          transactions: debitCount + creditCount,
          outgoing: debitCount,
          matched: state('MATCHED'),
          partiallyMatched: state('PARTIALLY_MATCHED'),
          suggested: state('SUGGESTED'),
          unmatched: state('UNMATCHED'),
          credits: creditCount,
          outgoingAmount: spent.toString(),
        };
      });
    });
  },
};

const unmatched: ReportDefinition = {
  type: 'unmatched',
  title: 'Unmatched transactions',
  capability: 'recon.manage',
  dateLabel: 'Transaction date',
  filters: ['from', 'to', 'status'],
  statuses: OPEN_STATES,
  columns: [
    date('date', 'Date'),
    text('statement', 'Statement'),
    text('description', 'Description'),
    text('reference', 'Reference'),
    text('currency', 'Currency'),
    amount('amount', 'Amount'),
    amount('unmatchedAmount', 'Still unmatched'),
    text('state', 'State'),
  ],
  async load(db, filters) {
    const rows = await db.bankTransaction.findMany({
      where: {
        txnDate: dateRange(filters),
        signedAmount: { lt: 0 },
        reconState: (filters.status as TxnReconState | undefined) ?? {
          in: OPEN_STATES,
        },
      },
      orderBy: [{ txnDate: 'desc' }, { id: 'asc' }],
      take: TAKE,
      include: {
        statement: { select: { fileName: true } },
        matches: {
          where: { status: 'CONFIRMED' },
          select: { matchedAmount: true },
        },
      },
    });
    return bounded(rows).map((row) => {
      const size = absoluteAmount(row);
      return {
        id: row.statementId,
        date: day(row.txnDate),
        statement: row.statement.fileName,
        description: row.description,
        reference: row.reference,
        currency: row.currency,
        amount: size.toString(),
        unmatchedAmount: size.sub(sumMatched(row.matches)).toString(),
        state: row.reconState,
      };
    });
  },
};

export const BANK_REPORTS = [reconciliation, unmatched];
