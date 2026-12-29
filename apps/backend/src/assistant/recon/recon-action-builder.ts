// What each reconciliation action would do to the statement as it is now: the card to show,
// the state the confirmation is bound to, and the service call that carries it out.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import { Money } from '../../common/money/money';
import { MatchDecisionService } from '../../reconciliation/match-decision.service';
import { MatchingRunService } from '../../reconciliation/matching-run.service';
import { transactionNotFound } from '../../reconciliation/reconciliation.errors';
import {
  unavailable,
  type BuiltAction,
  type ReconTarget,
} from './built-action';
import { InvoicePositions } from './invoice-position';
import { MatchActions } from './match-actions';
import { MoneyActions } from './money-actions';
import { ReconDataService, type StatementRows } from './recon-data.service';
import type { ReconAction, TransactionCardRow } from './recon.types';
import {
  decidedPayments,
  exactPairs,
  manualOption,
  positive,
} from './transaction-options';

export type { BuiltAction, ReconTarget } from './built-action';

/** Pairs listed on the confirm-all card; the rest are counted. */
const MAX_LISTED = 10;

@Injectable()
export class ReconActionBuilder {
  constructor(
    private readonly data: ReconDataService,
    private readonly decisions: MatchDecisionService,
    private readonly runs: MatchingRunService,
    private readonly positions: InvoicePositions,
    private readonly matches: MatchActions,
    private readonly money: MoneyActions,
  ) {}

  async build(
    user: AuthUser,
    action: ReconAction,
    target: ReconTarget,
  ): Promise<BuiltAction> {
    if (action === 'run_matching') {
      return this.matching(user, target.statementId);
    }
    if (action === 'confirm_exact') {
      return this.exact(user, target.statementId);
    }
    if (!target.transactionId) {
      throw new AppException('VALIDATION_FAILED', 'Name the bank row');
    }
    const statement = await this.data.load(
      user.organizationId,
      target.statementId,
    );
    const row = statement.rows.find(
      (found) => found.transactionId === target.transactionId,
    );
    if (!row) throw transactionNotFound();
    switch (action) {
      case 'record_payment':
        return this.money.record(user, statement, row, target);
      case 'allocate':
        return this.money.allocate(user, statement, row, target);
      case 'manual_match':
        return this.manual(user, statement, row, target);
      case 'unmatch':
        return this.matches.unmatch(user, row, target);
      default:
        return this.matches.decide(
          user,
          row,
          target,
          action === 'confirm_match',
        );
    }
  }

  /**
   * A payment the row itself offers, or one of the named invoice's vendor in the same
   * currency. Never one that was rejected for this row or is already matched to it.
   */
  private async manual(
    user: AuthUser,
    statement: StatementRows,
    row: TransactionCardRow,
    { statementId, paymentId, invoiceId }: ReconTarget,
  ): Promise<BuiltAction> {
    const unmatched = Money.parse(row.unmatchedAmount);
    if (row.isCredit || !positive(unmatched)) throw unavailable();
    let option = row.manualOptions.find((o) => o.paymentId === paymentId);
    if (!option && invoiceId) {
      const [invoice] = await this.positions.load(user.organizationId, [
        invoiceId,
      ]);
      const view = statement.views.find((v) => v.id === row.transactionId)!;
      const payment = statement.payments.find((p) => p.id === paymentId);
      if (
        invoice &&
        payment &&
        payment.vendorId === invoice.vendorId &&
        payment.currency === row.currency &&
        positive(payment.unmatched) &&
        !decidedPayments(view).has(payment.id)
      ) {
        option = manualOption(payment, unmatched);
      }
    }
    if (!option) throw unavailable();
    return this.matches.manual(user, row, option, statementId);
  }
  private async matching(
    user: AuthUser,
    statementId: string,
  ): Promise<BuiltAction> {
    const { summary, runs } = await this.data.load(
      user.organizationId,
      statementId,
    );
    return {
      view: {
        title: 'Find matches',
        details: [
          { label: 'Statement', value: summary.fileName },
          { label: 'Bank rows', value: String(summary.transactions) },
        ],
        effect:
          'Compares the unmatched debits with recorded payments and replaces the open suggestions. Nothing is confirmed.',
        warnings: [],
        reasonRequired: false,
      },
      state: [summary, runs],
      execute: (_key, _reason, context) =>
        this.runs.run(user, statementId, context),
    };
  }

  private async exact(
    user: AuthUser,
    statementId: string,
  ): Promise<BuiltAction> {
    const { summary, rows } = await this.data.load(
      user.organizationId,
      statementId,
    );
    const pairs = exactPairs(rows);
    if (!pairs.length) {
      throw new AppException(
        'CONFLICT',
        'There is no exact match left to confirm. Ask again to see the statement',
      );
    }
    const listed = pairs.slice(0, MAX_LISTED).map(({ row, option }) => ({
      label: `${row.date} ${row.description || row.reference}`.trim(),
      value: `${option.amount} ${row.currency} to payment ${option.paymentNumber}`,
    }));
    const more = pairs.length - listed.length;
    return {
      view: {
        title: `Confirm all exact matches (${pairs.length})`,
        details: [
          { label: 'Statement', value: summary.fileName },
          ...listed,
          ...(more ? [{ label: 'And', value: `${more} more` }] : []),
        ],
        effect:
          'Links each bank row to the payment that is already recorded. No new payment is created.',
        warnings: ['A row that no longer fits when you confirm is left open.'],
        reasonRequired: false,
      },
      state: pairs.map(({ row, option }) => [
        row.transactionId,
        row.unmatchedAmount,
        option,
      ]),
      rows: pairs.length,
      execute: (key, _reason, context) =>
        this.decisions.confirmExact(user, statementId, context, {
          matchIds: pairs.map(({ option }) => option.matchId),
          key,
        }),
    };
  }
}
