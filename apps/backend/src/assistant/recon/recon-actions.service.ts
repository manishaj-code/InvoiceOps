// Confirmed reconciliation actions. `propose` only reads and signs what it showed; `confirm`
// checks the row again and calls the service the screens use, which locks, writes and audits.
// Recording a payment moves no money, and a row that already has a payment gets no second one.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { CAPABILITIES } from '../../common/permissions';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { ActionSigner, keyOf } from '../actions/action-signer';
import { fingerprintOf, type ActionClaims } from '../actions/action-token';
import { InvoiceStates } from './invoice-states';
import { ReconActionBuilder, type ReconTarget } from './recon-action-builder';
import type { ReconAction, ReconConfirmationView } from './recon.types';

export type { ReconTarget } from './recon-action-builder';

export interface ReconOutcome {
  action: ReconAction;
  statementId: string;
  transactionId: string | null;
  alreadyDone: boolean;
  message: string;
}

const CAPABILITY = {
  run_matching: 'recon.manage',
  confirm_match: 'recon.manage',
  confirm_exact: 'recon.manage',
  reject_match: 'recon.manage',
  record_payment: 'payment.write',
  allocate: 'payment.write',
  manual_match: 'recon.manage',
  unmatch: 'recon.manage',
} as const;

const DONE: Record<ReconAction, string> = {
  run_matching: 'Matches searched.',
  confirm_match: 'Match confirmed.',
  confirm_exact: 'Exact matches confirmed.',
  reject_match: 'Suggestion rejected.',
  record_payment: 'Payment recorded and matched. No money was moved.',
  allocate: 'Payment allocated.',
  manual_match: 'Bank row matched to the payment.',
  unmatch: 'Match reversed. The payment and its allocations are unchanged.',
};

const matches = (count: number) =>
  `${count} exact ${count === 1 ? 'match' : 'matches'}`;

@Injectable()
export class ReconActionsService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly signer: ActionSigner,
    private readonly builder: ReconActionBuilder,
    private readonly states: InvoiceStates,
  ) {}

  async propose(
    user: AuthUser,
    action: ReconAction,
    target: ReconTarget,
  ): Promise<ReconConfirmationView> {
    this.assertRole(user, action);
    const { view, state } = await this.builder.build(user, action, target);
    return {
      action,
      statementId: target.statementId,
      transactionId: target.transactionId ?? null,
      ...view,
      ...this.signer.sign({
        organizationId: user.organizationId,
        userId: user.userId,
        action,
        ...target,
        fingerprint: fingerprintOf(state),
      }),
    };
  }

  /** `claims` are already verified and belong to the caller. */
  async confirm(
    user: AuthUser,
    claims: ActionClaims,
    reason: string | undefined,
    context: RequestContext,
  ): Promise<ReconOutcome> {
    const action = claims.action as ReconAction;
    this.assertRole(user, action);
    if ((action === 'reject_match' || action === 'unmatch') && !reason) {
      throw new AppException(
        'VALIDATION_FAILED',
        action === 'unmatch'
          ? 'Say why the match is being reversed'
          : 'Say why the suggestion is wrong',
      );
    }
    if (await this.done(user, claims)) return this.repeated(user, claims);

    let shown = 0;
    try {
      const target = { ...claims, statementId: claims.statementId! };
      const built = await this.builder.build(user, action, target);
      if (claims.fingerprint !== fingerprintOf(built.state)) {
        throw new AppException(
          'CONFLICT',
          'The statement changed after you were asked to confirm. Ask again to see its current values',
        );
      }
      shown = built.rows ?? 0;
      await built.execute(keyOf(claims), reason ?? '', context);
    } catch (error) {
      // Two confirmations at once: the one that lost finds the other one's record.
      if (await this.done(user, claims)) return this.repeated(user, claims);
      throw error;
    }
    if (action !== 'confirm_exact') {
      const after = await this.states.describe(user, claims);
      return this.outcome(claims, false, `${DONE[action]}${after}`);
    }

    const confirmed = await this.exactCount(user, claims);
    const left = shown - confirmed;
    const open =
      left > 0
        ? ` ${left} could not be confirmed; ask to see the statement.`
        : '';
    return this.outcome(
      claims,
      false,
      `Confirmed ${matches(confirmed)}.${open}`,
    );
  }

  private async repeated(
    user: AuthUser,
    claims: ActionClaims,
  ): Promise<ReconOutcome> {
    if (claims.action !== 'confirm_exact') return this.outcome(claims, true);
    // It may have stopped part way, so say how many this confirmation really covered.
    const confirmed = await this.exactCount(user, claims);
    return this.outcome(
      claims,
      true,
      `Already done: this confirmation covered ${matches(confirmed)}. Nothing was changed again.`,
    );
  }

  private exactCount(user: AuthUser, claims: ActionClaims): Promise<number> {
    return this.tenant.forOrg(user.organizationId).auditLog.count({
      where: {
        action: 'match.confirmed',
        after: {
          path: ['idempotencyKey'],
          string_starts_with: `${keyOf(claims)}:`,
        },
      },
    });
  }

  /** The record this confirmation leaves behind, if it was already carried out. */
  private async done(user: AuthUser, claims: ActionClaims): Promise<boolean> {
    const db = this.tenant.forOrg(user.organizationId);
    const key = keyOf(claims);
    switch (claims.action) {
      case 'record_payment':
        return (await db.payment.count({ where: { idempotencyKey: key } })) > 0;
      case 'allocate':
        return (
          (await db.paymentAllocation.count({
            where: {
              paymentId: claims.paymentId,
              idempotencyKey: { in: [key, `${key}#surplus`] },
            },
          })) > 0
        );
      case 'unmatch':
        return (
          (await db.reconciliationMatch.count({
            where: {
              id: claims.matchId,
              status: 'REVERSED',
              reversedById: user.userId,
            },
          })) > 0
        );
      case 'manual_match':
      case 'confirm_match':
        return (
          (await db.auditLog.count({
            where: {
              action: 'match.confirmed',
              after: { path: ['idempotencyKey'], equals: key },
            },
          })) > 0
        );
      case 'confirm_exact':
        return (await this.exactCount(user, claims)) > 0;
      case 'reject_match':
        return (
          (await db.reconciliationMatch.count({
            where: {
              id: claims.matchId,
              status: 'REJECTED',
              decidedById: user.userId,
            },
          })) > 0
        );
      default:
        // A matching run has no key; the run count makes a repeat stale.
        return false;
    }
  }

  private assertRole(user: AuthUser, action: ReconAction): void {
    const roles = CAPABILITIES[CAPABILITY[action]];
    if (!roles.some((role) => role === user.role)) {
      throw new AppException(
        'FORBIDDEN',
        'Your role cannot change reconciliation records',
      );
    }
  }

  private outcome(
    claims: ActionClaims,
    alreadyDone: boolean,
    message?: string,
  ): ReconOutcome {
    const action = claims.action as ReconAction;
    return {
      action,
      statementId: claims.statementId!,
      transactionId: claims.transactionId ?? null,
      alreadyDone,
      message:
        message ??
        (alreadyDone
          ? `Already done: ${DONE[action].toLowerCase()} Nothing was changed again.`
          : DONE[action]),
    };
  }
}
