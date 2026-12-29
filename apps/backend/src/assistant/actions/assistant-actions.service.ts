// Confirmed actions of the assistant. `propose` only reads and signs what it showed;
// `confirm` checks the person, the record and the rules again and then calls the same service
// the screens use, which locks, writes and audits. Nothing here writes to a table itself.
import { Injectable } from '@nestjs/common';
import { DecisionService } from '../../approvals/decision.service';
import { SubmissionService } from '../../approvals/submission.service';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import { CAPABILITIES } from '../../common/permissions';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { AssistantResultsService } from '../assistant-results.service';
import type { AssistantInvoice } from '../assistant.types';
import type { AssistantAction } from '../workflow/invoice-workflow';
import {
  ReconActionsService,
  type ReconOutcome,
} from '../recon/recon-actions.service';
import { isReconAction } from '../recon/recon.types';
import { ActionAuditService } from './action-audit.service';
import { ActionSigner, keyOf } from './action-signer';
import { fingerprintOf, type ActionClaims } from './action-token';

type InvoiceClaims = ActionClaims & {
  action: AssistantAction;
  invoiceId: string;
};

export interface ConfirmationView {
  action: AssistantAction;
  invoiceId: string;
  invoiceNumber: string | null;
  vendorName: string | null;
  fileName: string;
  currency: string | null;
  totalAmount: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  /** What confirming will do, in one sentence. */
  effect: string;
  /** Things worth reading before confirming. */
  warnings: string[];
  token: string;
  /** ISO time after which the token is refused. */
  expiresAt: string;
}

export interface ActionOutcome {
  action: AssistantAction;
  invoiceId: string;
  /** True when this confirmation had already been carried out. */
  alreadyDone: boolean;
  message: string;
}

const EFFECT: Record<AssistantAction, string> = {
  submit:
    'Sends the invoice to approval. It is checked again first, and you can no longer approve it yourself when your organization separates the two.',
  approve: 'Approves the invoice so that payments can be recorded against it.',
};

const DONE: Record<AssistantAction, string> = {
  submit: 'Submitted for approval.',
  approve: 'Approved.',
};

const CAPABILITY = {
  submit: 'invoice.submit',
  approve: 'invoice.approve',
} as const;

const APPROVAL_ROW = { submit: 'SUBMITTED', approve: 'APPROVED' } as const;

@Injectable()
export class AssistantActionsService {
  constructor(
    private readonly signer: ActionSigner,
    private readonly tenant: TenantPrisma,
    private readonly results: AssistantResultsService,
    private readonly submissions: SubmissionService,
    private readonly decisions: DecisionService,
    private readonly recon: ReconActionsService,
    private readonly trail: ActionAuditService,
  ) {}

  /** The card a person confirms. Refused, with the reason, when the action is not open. */
  async propose(
    user: AuthUser,
    action: AssistantAction,
    invoiceId: string,
  ): Promise<ConfirmationView> {
    this.assertRole(user, action);
    const invoice = await this.open(user, action, invoiceId);
    const signed = this.signer.sign({
      organizationId: user.organizationId,
      userId: user.userId,
      action,
      invoiceId,
      fingerprint: await this.fingerprint(user, invoice),
    });
    return {
      action,
      invoiceId,
      invoiceNumber: invoice.invoiceNumber,
      vendorName: invoice.vendorName,
      fileName: invoice.fileName,
      currency: invoice.currency,
      totalAmount: invoice.totalAmount,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.dueDate,
      effect: EFFECT[action],
      warnings: invoice.workflow.reviewReasons,
      ...signed,
    };
  }

  async confirm(
    user: AuthUser,
    token: string,
    context: RequestContext,
    reason?: string,
  ): Promise<ActionOutcome | ReconOutcome> {
    const claims = this.signer.read(token);
    if (
      claims.organizationId !== user.organizationId ||
      claims.userId !== user.userId
    ) {
      throw new AppException(
        'FORBIDDEN',
        'This confirmation was not issued to you',
      );
    }
    const outcome = isReconAction(claims.action)
      ? await this.recon.confirm(user, claims, reason, context)
      : await this.confirmInvoice(user, claims as InvoiceClaims, context);
    await this.trail.record(user, claims, context);
    return outcome;
  }

  private async confirmInvoice(
    user: AuthUser,
    own: InvoiceClaims,
    context: RequestContext,
  ): Promise<ActionOutcome> {
    this.assertRole(user, own.action);
    if (await this.done(user, own)) return this.outcome(own, true);

    try {
      await this.execute(user, own, context);
    } catch (error) {
      // Two confirmations at once: the one that lost finds the other one's record.
      if (await this.done(user, own)) return this.outcome(own, true);
      throw error;
    }
    return this.outcome(own, false);
  }

  private async execute(
    user: AuthUser,
    claims: InvoiceClaims,
    context: RequestContext,
  ): Promise<void> {
    const { action, invoiceId } = claims;
    const invoice = await this.open(user, action, invoiceId, claims);
    const expected = {
      version: invoice.version,
      idempotencyKey: keyOf(claims),
    };
    if (action === 'submit') {
      await this.submissions.submit(user, invoiceId, context, expected);
      return;
    }
    await this.decisions.decide(user, invoiceId, 'APPROVED', expected, context);
  }

  /** The invoice, when the action is open on it and it is still what was confirmed. */
  private async open(
    user: AuthUser,
    action: AssistantAction,
    invoiceId: string,
    claims?: InvoiceClaims,
  ) {
    const [invoice] = await this.results.invoices(user, [invoiceId]);
    const version = await this.version(user, invoiceId);
    if (
      claims &&
      claims.fingerprint !== (await this.fingerprint(user, invoice))
    ) {
      throw new AppException(
        'CONFLICT',
        'The invoice changed after you were asked to confirm. Ask again to see its current values',
      );
    }
    const eligibility = invoice.workflow[action];
    if (!eligibility.allowed) {
      throw new AppException(eligibility.code, eligibility.reason);
    }
    return { ...invoice, version };
  }

  private async version(user: AuthUser, invoiceId: string): Promise<number> {
    const row = await this.tenant
      .forOrg(user.organizationId)
      .invoice.findFirst({
        where: { id: invoiceId, deletedAt: null },
        select: { version: true },
      });
    if (!row) throw new AppException('NOT_FOUND', 'Invoice not found');
    return row.version;
  }

  private async fingerprint(
    user: AuthUser,
    invoice: AssistantInvoice,
  ): Promise<string> {
    return fingerprintOf([
      await this.version(user, invoice.invoiceId),
      invoice.invoiceNumber,
      invoice.vendorName,
      invoice.currency,
      invoice.totalAmount,
      invoice.invoiceDate,
      invoice.dueDate,
      invoice.validationStatus,
      invoice.workflow.reviewStatus,
      invoice.workflow.approvalStatus,
      invoice.workflow.openDuplicates,
      invoice.workflow.reviewReasons,
    ]);
  }

  private async done(user: AuthUser, claims: InvoiceClaims): Promise<boolean> {
    const rows = await this.tenant.forOrg(user.organizationId).approval.count({
      where: {
        invoiceId: claims.invoiceId,
        userId: user.userId,
        action: APPROVAL_ROW[claims.action],
        idempotencyKey: keyOf(claims),
      },
    });
    return rows > 0;
  }

  private assertRole(user: AuthUser, action: AssistantAction): void {
    const roles = CAPABILITIES[CAPABILITY[action]];
    if (!roles.some((role) => role === user.role)) {
      throw new AppException(
        'FORBIDDEN',
        `Your role cannot ${action} invoices`,
      );
    }
  }

  private outcome(claims: InvoiceClaims, alreadyDone: boolean): ActionOutcome {
    return {
      action: claims.action,
      invoiceId: claims.invoiceId,
      alreadyDone,
      message: alreadyDone
        ? `Already done: ${DONE[claims.action].toLowerCase()} Nothing was changed again.`
        : DONE[claims.action],
    };
  }
}
