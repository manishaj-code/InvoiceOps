// Decisions about a bank row and a payment that is already recorded: confirm or reject a
// suggestion, match by hand, and reverse a confirmed match. None of them creates money.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { Money } from '../../common/money/money';
import { MatchDecisionService } from '../../reconciliation/match-decision.service';
import { MatchDismissalService } from '../../reconciliation/match-dismissal.service';
import {
  rowDetails,
  unavailable,
  type BuiltAction,
  type ReconTarget,
} from './built-action';
import type { TransactionCardRow } from './recon.types';

const applied = (numbers: string[]) =>
  numbers.length ? numbers.join(', ') : 'no invoice yet';

@Injectable()
export class MatchActions {
  constructor(
    private readonly decisions: MatchDecisionService,
    private readonly dismissals: MatchDismissalService,
  ) {}

  decide(
    user: AuthUser,
    row: TransactionCardRow,
    { statementId, matchId }: ReconTarget,
    confirming: boolean,
  ): BuiltAction {
    const option = row.suggestions.find((s) => s.matchId === matchId);
    if (!option || (confirming && !option.canConfirm)) throw unavailable();
    return {
      view: {
        title: confirming ? 'Confirm match' : 'Reject suggestion',
        details: [
          ...rowDetails(row),
          {
            label: 'Payment',
            value: `${option.paymentNumber} ${option.vendorName ?? ''}`.trim(),
          },
          ...(option.amount
            ? [
                {
                  label: 'Matched amount',
                  value: `${option.amount} ${row.currency}`,
                },
              ]
            : []),
        ],
        effect: confirming
          ? 'Links the bank row to the payment that is already recorded. No new payment is created.'
          : 'Removes the suggestion and does not propose this pair again.',
        warnings: [],
        reasonRequired: !confirming,
      },
      state: [row.reconState, row.unmatchedAmount, option],
      execute: (key, reason, context) =>
        confirming
          ? this.decisions.confirm(
              user,
              statementId,
              {
                bankTransactionId: row.transactionId,
                paymentId: option.paymentId,
                amount: option.amount!,
                idempotencyKey: key,
              },
              context,
            )
          : this.dismissals.reject(
              user,
              statementId,
              { matchId: option.matchId, reason },
              context,
            ),
    };
  }

  /** The payment must be one the row or the invoice comparison offered. */
  manual(
    user: AuthUser,
    row: TransactionCardRow,
    option: TransactionCardRow['manualOptions'][number],
    statementId: string,
  ): BuiltAction {
    const rest = Money.parse(row.unmatchedAmount).sub(
      Money.parse(option.amount),
    );
    const partial = rest.cmp(Money.zero()) > 0;
    return {
      view: {
        title: 'Match by hand',
        details: [
          ...rowDetails(row),
          {
            label: 'Payment',
            value: `${option.paymentNumber} ${option.vendorName ?? ''}`.trim(),
          },
          {
            label: 'Payment applied to',
            value: applied(option.invoiceNumbers),
          },
          {
            label: 'Matched amount',
            value: `${option.amount} ${row.currency}`,
          },
        ],
        effect:
          'Links the bank row to the payment that is already recorded. No new payment is created and no invoice balance changes.',
        warnings: [
          ...(partial
            ? [
                `This is a partial match: ${rest.toString()} ${row.currency} of the bank row stays unmatched.`,
              ]
            : []),
          ...(option.invoiceNumbers.length
            ? []
            : ['This payment is not applied to any invoice yet.']),
        ],
        reasonRequired: false,
      },
      state: [row.reconState, row.unmatchedAmount, option],
      execute: (key, _reason, context) =>
        this.decisions.confirm(
          user,
          statementId,
          {
            bankTransactionId: row.transactionId,
            paymentId: option.paymentId,
            amount: option.amount,
            idempotencyKey: key,
          },
          context,
        ),
    };
  }

  unmatch(
    user: AuthUser,
    row: TransactionCardRow,
    { matchId }: ReconTarget,
  ): BuiltAction {
    const match = row.matched.find((m) => m.matchId === matchId);
    if (!match) throw unavailable();
    return {
      view: {
        title: 'Unmatch',
        details: [
          ...rowDetails(row),
          {
            label: 'Payment',
            value: `${match.paymentNumber} ${match.vendorName ?? ''}`.trim(),
          },
          { label: 'Payment applied to', value: applied(match.invoiceNumbers) },
          ...(match.amount
            ? [
                {
                  label: 'Matched amount',
                  value: `${match.amount} ${row.currency}`,
                },
              ]
            : []),
        ],
        effect:
          'Reverses the confirmed match and keeps it in the history. The payment and its allocations stay, so invoice balances do not change.',
        warnings: match.invoiceNumbers.length
          ? [
              'The invoices stay as paid. To undo the payment itself, void it in Payments.',
            ]
          : [],
        reasonRequired: true,
      },
      state: [row.reconState, row.unmatchedAmount, match],
      execute: (_key, reason, context) =>
        this.dismissals.reverse(user, match.matchId, reason, context),
    };
  }
}
