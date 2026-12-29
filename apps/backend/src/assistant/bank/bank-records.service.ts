// "That payment", "the same reference" and the reconciliation history. Read-only and
// org-scoped; every id sent by the browser is looked up within the organization.
import { Injectable } from '@nestjs/common';
import { MatchStatus } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth-user';
import { Money } from '../../common/money/money';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { isoDate } from '../../reconciliation/match-store';
import { transactionNotFound } from '../../reconciliation/reconciliation.errors';
import { memberNames } from '../../users/member-names';
import type { ChatCard, DataScope } from '../chat/cards';
import { ReconDataService } from '../recon/recon-data.service';
import type { TransactionCardRow } from '../recon/recon.types';
import {
  BANK_ROW_INCLUDE,
  BankSearchService,
  bankRowView,
  canSeeBank,
  NO_BANK_ACCESS,
} from './bank-search.service';
import type { BankRowView, HistoryEntry } from './bank.types';

const HISTORY_SHOWN = 20;

const text = (message: string): ChatCard => ({
  type: 'text',
  tone: 'info',
  text: message,
});

const ask = (question: string, choices: string[] = []): ChatCard => ({
  type: 'clarification',
  question,
  choices,
});

const MATCH_STATE: Record<string, string> = {
  MATCHED: 'is matched',
  PARTIALLY_MATCHED: 'is partly matched',
  SUGGESTED: 'has a suggested match that nobody has confirmed',
  UNMATCHED: 'is not matched',
};

/** What the records say about one bank row, in one paragraph. */
export function describeRow(row: BankRowView): string {
  const what = `Bank row of ${row.date}: ${row.currency} ${row.amount} ${row.isCredit ? 'received' : 'paid out'}${row.reference ? `, reference ${row.reference}` : ', no reference'}.`;
  if (row.isCredit) {
    return `${what} Money received is never matched to a vendor invoice.`;
  }
  const state = `It ${MATCH_STATE[row.reconState] ?? row.reconState}.`;
  if (row.matched.length === 0) {
    return `${what} ${state} No payment is confirmed for it, so it does not show that any invoice was paid.`;
  }
  const listed = row.matched
    .map(
      (match) =>
        `${match.paymentNumber}${match.invoiceNumbers.length ? ` (applied to ${match.invoiceNumbers.join(', ')})` : ' (not applied to an invoice)'}`,
    )
    .join('; ');
  return `${what} ${state} Confirmed payment: ${listed}.`;
}

@Injectable()
export class BankRecordsService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly data: ReconDataService,
    private readonly search: BankSearchService,
  ) {}

  /** The bank rows "that payment" points at: one is shown, several are listed to choose. */
  async transaction(user: AuthUser, ids: string[]): Promise<ChatCard[]> {
    if (!canSeeBank(user)) return [NO_BANK_ACCESS];
    const rows = await this.rows(user.organizationId, ids);
    if (rows.length > 1) {
      return [
        ask(
          'The last answer showed several bank rows. Which one do you mean? Use the Show button on its row, or give its reference.',
        ),
      ];
    }
    const [row] = rows;
    const card = await this.data.row(
      user.organizationId,
      row.statementId,
      row.transactionId,
    );
    return [text(describeRow(row)), this.actionsFor(row, card)];
  }

  /** Bank rows sharing the reference of the selected row, or of the invoice's payments. */
  async sameReference(
    user: AuthUser,
    transactionIds: string[],
    invoiceIds: string[],
    statementId: string | undefined,
  ): Promise<ChatCard[]> {
    if (!canSeeBank(user)) return [NO_BANK_ACCESS];
    const references = await this.references(
      user.organizationId,
      transactionIds,
      invoiceIds,
    );
    if (references === null) {
      return [
        ask(
          'The same reference as what? Name an invoice number or a reference, or show a bank row first.',
        ),
      ];
    }
    if (references.length === 0) {
      return [text('No payment reference is recorded there.')];
    }
    if (references.length > 1) {
      return [
        ask(
          'There is more than one reference. Which one do you mean?',
          references
            .slice(0, 5)
            .map(
              (reference) => `Show transactions with reference ${reference}`,
            ),
        ),
      ];
    }
    return this.search.search(user, { reference: references[0] }, statementId);
  }

  /** Confirmed, rejected and reversed matches, newest first. */
  async history(
    user: AuthUser,
    statementId: string | undefined,
    currentOnly: boolean,
  ): Promise<ChatCard[]> {
    if (!canSeeBank(user)) return [NO_BANK_ACCESS];
    if (currentOnly && !statementId) {
      return [text('No bank statement has been uploaded in this chat yet.')];
    }
    const db = this.tenant.forOrg(user.organizationId);
    const where = {
      status: {
        in: [MatchStatus.CONFIRMED, MatchStatus.REJECTED, MatchStatus.REVERSED],
      },
      ...(currentOnly && { bankTransaction: { statementId } }),
    };
    const [total, rows] = await Promise.all([
      db.reconciliationMatch.count({ where }),
      db.reconciliationMatch.findMany({
        where,
        include: {
          bankTransaction: true,
          payment: { select: { paymentNumber: true } },
        },
        orderBy: [{ decidedAt: 'desc' }, { id: 'asc' }],
        take: HISTORY_SHOWN,
      }),
    ]);
    if (total === 0) {
      return [text('No match has been confirmed, rejected or reversed yet.')];
    }
    const nameOf = await memberNames(
      db,
      rows.flatMap((row) => [row.decidedById, row.reversedById]),
    );
    const person = (id: string | null) =>
      id ? (nameOf(id)?.name ?? 'a former member') : null;
    const entries: HistoryEntry[] = rows.map((row) => {
      const txn = row.bankTransaction;
      const signed = Money.fromDecimal(txn.signedAmount);
      return {
        matchId: row.id,
        transactionId: txn.id,
        status: row.status,
        transactionDate: isoDate(txn.txnDate),
        description: txn.description ?? txn.reference ?? '',
        amount: (signed.cmp(Money.zero()) < 0
          ? Money.zero().sub(signed)
          : signed
        ).toString(),
        currency: txn.currency,
        paymentNumber: row.payment?.paymentNumber ?? null,
        decidedBy: person(row.decidedById),
        decidedAt: row.decidedAt?.toISOString() ?? null,
        reversedBy: person(row.reversedById),
        reversedAt: row.reversedAt?.toISOString() ?? null,
        reversalReason: row.reversalReason,
      };
    });
    const scope: DataScope = currentOnly ? 'current_upload' : 'organization';
    return [{ type: 'recon_history', scope, total, entries }];
  }

  private async rows(
    organizationId: string,
    ids: string[],
  ): Promise<BankRowView[]> {
    const rows = await this.tenant
      .forOrg(organizationId)
      .bankTransaction.findMany({
        where: { id: { in: ids } },
        include: BANK_ROW_INCLUDE,
      });
    if (rows.length !== ids.length) throw transactionNotFound();
    return rows.map(bankRowView);
  }

  private actionsFor(row: BankRowView, card: TransactionCardRow): ChatCard {
    return {
      type: 'transactions',
      scope: 'organization',
      statementId: row.statementId,
      total: 1,
      transactions: [card],
    };
  }

  /** Null when nothing says which reference is meant. */
  private async references(
    organizationId: string,
    transactionIds: string[],
    invoiceIds: string[],
  ): Promise<string[] | null> {
    let found: (string | null)[];
    if (transactionIds.length === 1) {
      const [row] = await this.rows(organizationId, transactionIds);
      found = [row.reference];
    } else if (invoiceIds.length === 1) {
      const allocations = await this.tenant
        .forOrg(organizationId)
        .paymentAllocation.findMany({
          where: { invoiceId: invoiceIds[0], reversedAt: null },
          select: { payment: { select: { reference: true } } },
        });
      found = allocations.map(({ payment }) => payment.reference);
    } else {
      return null;
    }
    return [...new Set(found.filter((value): value is string => !!value))];
  }
}
