// Searches the organization's bank rows for the chat and returns one page, with the number and
// value of everything that matched. Read-only and org-scoped.
import { Injectable } from '@nestjs/common';
import { MatchStatus, Prisma, TxnReconState } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth-user';
import { Money } from '../../common/money/money';
import { CAPABILITIES } from '../../common/permissions';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { isoDate } from '../../reconciliation/match-store';
import type { ChatCard } from '../chat/cards';
import { resolvePeriod } from '../kpi/period';
import {
  BANK_PAGE_SIZE,
  type BankDirection,
  type BankRowView,
  type BankSearchCard,
  type BankSearchQuery,
  type BankState,
} from './bank.types';

export const NO_BANK_ACCESS: ChatCard = {
  type: 'text',
  tone: 'info',
  text: 'Your role cannot see bank records.',
};

export const canSeeBank = (user: AuthUser): boolean =>
  CAPABILITIES['recon.manage'].some((role) => role === user.role);

const STATE: Record<BankState, TxnReconState> = {
  unmatched: TxnReconState.UNMATCHED,
  suggested: TxnReconState.SUGGESTED,
  partially_matched: TxnReconState.PARTIALLY_MATCHED,
  matched: TxnReconState.MATCHED,
};

const STATE_LABELS: Record<BankState, string> = {
  unmatched: 'Unmatched',
  suggested: 'Suggested, not confirmed',
  partially_matched: 'Partly matched',
  matched: 'Matched',
};

export const BANK_ROW_INCLUDE = {
  statement: { select: { fileName: true } },
  matches: {
    where: { status: MatchStatus.CONFIRMED },
    include: {
      payment: {
        select: {
          paymentNumber: true,
          allocations: {
            where: { reversedAt: null },
            select: { invoice: { select: { invoiceNumber: true } } },
          },
        },
      },
    },
  },
} satisfies Prisma.BankTransactionInclude;

type Row = Prisma.BankTransactionGetPayload<{
  include: typeof BANK_ROW_INCLUDE;
}>;

const size = (signed: {
  toFixed(): string;
}): { amount: string; out: boolean } => {
  const value = Money.fromDecimal(signed);
  const out = value.cmp(Money.zero()) < 0;
  return { amount: (out ? Money.zero().sub(value) : value).toString(), out };
};

export function bankRowView(row: Row): BankRowView {
  const { amount, out } = size(row.signedAmount);
  return {
    transactionId: row.id,
    statementId: row.statementId,
    fileName: row.statement.fileName,
    date: isoDate(row.txnDate),
    description: row.description ?? '',
    reference: row.reference ?? '',
    amount,
    currency: row.currency,
    isCredit: !out,
    reconState: row.reconState,
    matched: row.matches.flatMap((match) =>
      match.payment
        ? [
            {
              paymentNumber: match.payment.paymentNumber,
              invoiceNumbers: match.payment.allocations.flatMap(
                ({ invoice }) => invoice.invoiceNumber ?? [],
              ),
            },
          ]
        : [],
    ),
  };
}

/** The amount bounds of one direction; money out is stored negative. */
function signedWhere(
  { over, under, atLeast, atMost }: BankSearchQuery,
  direction: BankDirection,
): Prisma.BankTransactionWhereInput {
  if (direction === 'incoming') {
    return {
      signedAmount: {
        gt: over ?? '0',
        lt: under,
        gte: atLeast,
        lte: atMost,
      },
    };
  }
  const minus = (value: string | undefined) => value && `-${value}`;
  return {
    signedAmount: {
      lt: minus(over) ?? '0',
      gt: minus(under),
      lte: minus(atLeast),
      gte: minus(atMost),
    },
  };
}

function filterList(query: BankSearchQuery, window: string) {
  const amounts = [
    query.over && `over ${query.over}`,
    query.under && `under ${query.under}`,
    query.atLeast && `at least ${query.atLeast}`,
    query.atMost && `at most ${query.atMost}`,
  ].filter(Boolean);
  return [
    query.state && { label: 'State', value: STATE_LABELS[query.state] },
    query.direction && {
      label: 'Direction',
      value: query.direction === 'outgoing' ? 'Money out' : 'Money in',
    },
    query.currency && { label: 'Currency', value: query.currency },
    amounts.length > 0 && { label: 'Amount', value: amounts.join(', ') },
    query.period && { label: 'Transaction date', value: window },
    query.reference && { label: 'Reference', value: query.reference },
    query.text && { label: 'Mentions', value: query.text },
  ].filter((entry) => !!entry);
}

@Injectable()
export class BankSearchService {
  constructor(private readonly tenant: TenantPrisma) {}

  async search(
    user: AuthUser,
    query: BankSearchQuery,
    statementId: string | undefined,
    today: Date = new Date(),
  ): Promise<ChatCard[]> {
    if (!canSeeBank(user)) return [NO_BANK_ACCESS];
    const current = query.scope === 'current_upload';
    if (current && !statementId) {
      return [
        {
          type: 'text',
          tone: 'info',
          text: 'No bank statement has been uploaded in this chat yet.',
        },
      ];
    }
    const db = this.tenant.forOrg(user.organizationId);
    const window = resolvePeriod(query.period ?? 'all_time', today);
    const directions: BankDirection[] = query.direction
      ? [query.direction]
      : ['outgoing', 'incoming'];
    const contains = (value: string) => ({
      contains: value,
      mode: 'insensitive' as const,
    });

    const base: Prisma.BankTransactionWhereInput[] = [];
    if (current) base.push({ statementId });
    if (query.state) base.push({ reconState: STATE[query.state] });
    if (query.currency) base.push({ currency: query.currency });
    if (window.from && window.to) {
      base.push({
        txnDate: {
          gte: new Date(`${window.from}T00:00:00.000Z`),
          lte: new Date(`${window.to}T00:00:00.000Z`),
        },
      });
    }
    if (query.reference) {
      base.push({
        reference: { equals: query.reference, mode: 'insensitive' },
      });
    }
    if (query.text) {
      base.push({
        OR: [
          { description: contains(query.text) },
          { reference: contains(query.text) },
        ],
      });
    }
    const where: Prisma.BankTransactionWhereInput = {
      AND: [...base, { OR: directions.map((d) => signedWhere(query, d)) }],
    };

    const page = Number(query.page ?? '1');
    const [total, rows, ...sums] = await Promise.all([
      db.bankTransaction.count({ where }),
      db.bankTransaction.findMany({
        where,
        include: BANK_ROW_INCLUDE,
        orderBy: [{ txnDate: 'desc' }, { rowNumber: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * BANK_PAGE_SIZE,
        take: BANK_PAGE_SIZE,
      }),
      ...directions.map((direction) =>
        db.bankTransaction.groupBy({
          by: ['currency'],
          where: { AND: [...base, signedWhere(query, direction)] },
          orderBy: { currency: 'asc' },
          _count: { _all: true },
          _sum: { signedAmount: true },
        }),
      ),
    ]);

    const totals: BankSearchCard['totals'] = sums.flatMap((groups, index) =>
      groups.map((group) => ({
        direction: directions[index],
        currency: group.currency,
        amount: size(group._sum.signedAmount!).amount,
        count: group._count._all,
      })),
    );
    const notes: string[] = [];
    if (query.reference) {
      const payments = await db.payment.findMany({
        where: {
          status: 'RECORDED',
          reference: { equals: query.reference, mode: 'insensitive' },
        },
        select: { paymentNumber: true },
        orderBy: { paymentNumber: 'asc' },
        take: BANK_PAGE_SIZE,
      });
      notes.push(
        payments.length
          ? `Recorded payments with this reference: ${payments.map((p) => p.paymentNumber).join(', ')}.`
          : 'No recorded payment carries this reference.',
      );
    }
    notes.push('A bank row does not show that an invoice is paid.');

    return [
      {
        type: 'bank_search',
        scope: current ? 'current_upload' : 'organization',
        title: `${total} matching bank transaction${total === 1 ? '' : 's'}`,
        query,
        total,
        page,
        pageSize: BANK_PAGE_SIZE,
        filters: filterList(query, window.label),
        totals,
        notes,
        rows: rows.map(bankRowView),
      },
    ];
  }
}
