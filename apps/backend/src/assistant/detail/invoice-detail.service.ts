// Everything stored about one invoice, for the detail card. Read-only and org-scoped. Payment
// and bank records follow the same capabilities as their own screens.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { Money } from '../../common/money/money';
import { CAPABILITIES, type Capability } from '../../common/permissions';
import { InvoiceQueryService } from '../../invoices/invoice-query.service';
import { InvoicePaymentsService } from '../../payments/invoice-payments.service';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import type { AssistantInvoice } from '../assistant.types';
import type { DuplicateComparison } from '../chat/cards';
import { findMentions } from './bank-mentions';
import type { Aspect } from './aspects';
import { answerFor } from './detail-answer';
import type {
  DetailApproval,
  DetailMatch,
  DetailPayments,
  DetailRecords,
  InvoiceDetailCard,
} from './detail.types';

const can = (user: AuthUser, capability: Capability): boolean =>
  CAPABILITIES[capability].some((role) => role === user.role);

export interface DetailRequest {
  user: AuthUser;
  invoice: AssistantInvoice;
  scope: InvoiceDetailCard['scope'];
  aspect: Aspect;
  duplicates: DuplicateComparison['matches'];
}

@Injectable()
export class InvoiceDetailService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly invoices: InvoiceQueryService,
    private readonly invoicePayments: InvoicePaymentsService,
  ) {}

  async card({
    user,
    invoice,
    scope,
    aspect,
    duplicates,
  }: DetailRequest): Promise<InvoiceDetailCard> {
    const [approvals, payments, matches] = await Promise.all([
      this.approvals(user.organizationId, invoice.invoiceId),
      can(user, 'payment.view')
        ? this.payments(user.organizationId, invoice.invoiceId)
        : null,
      can(user, 'recon.manage')
        ? this.matches(user.organizationId, invoice.invoiceId)
        : null,
    ]);
    const mentions = matches
      ? await findMentions(
          this.tenant.forOrg(user.organizationId),
          invoice,
          matches,
        )
      : null;
    const records: DetailRecords = {
      approvals,
      duplicates,
      payments,
      matches,
      mentions,
    };
    return {
      type: 'invoice_detail',
      scope,
      aspect,
      answer: answerFor(aspect, {
        ...records,
        invoice,
        today: new Date().toISOString().slice(0, 10),
      }),
      invoice,
      ...records,
    };
  }

  private async approvals(
    organizationId: string,
    invoiceId: string,
  ): Promise<DetailApproval[]> {
    const activity = await this.invoices.activity(organizationId, invoiceId);
    return activity
      .filter((item) => item.source === 'APPROVAL')
      .map((item) => ({
        action: item.action,
        by: item.actor?.name ?? null,
        comment: item.comment,
        at: item.createdAt,
      }));
  }

  private async payments(
    organizationId: string,
    invoiceId: string,
  ): Promise<DetailPayments> {
    const summary = await this.invoicePayments.summary(
      organizationId,
      invoiceId,
    );
    return {
      outstanding: summary.outstanding,
      allocated: summary.allocated,
      adjusted: summary.adjusted,
      allocations: summary.allocations.map((allocation) => ({
        paymentNumber: allocation.payment.paymentNumber,
        paymentDate: allocation.payment.paymentDate,
        reference: allocation.payment.reference,
        amount: allocation.amount,
        reversed: allocation.reversedAt !== null,
      })),
      adjustments: summary.adjustments.map(({ amount, reason, createdAt }) => ({
        amount,
        reason,
        createdAt,
      })),
    };
  }

  /** Bank rows matched, or suggested, to a payment that is applied to this invoice. */
  private async matches(
    organizationId: string,
    invoiceId: string,
  ): Promise<DetailMatch[]> {
    const rows = await this.tenant
      .forOrg(organizationId)
      .reconciliationMatch.findMany({
        where: {
          status: { in: ['CONFIRMED', 'SUGGESTED'] },
          payment: {
            allocations: { some: { invoiceId, reversedAt: null } },
          },
        },
        include: {
          bankTransaction: true,
          payment: { select: { paymentNumber: true } },
        },
        orderBy: { createdAt: 'asc' },
      });
    return rows.map((row) => {
      const txn = row.bankTransaction;
      const signed = Money.fromDecimal(txn.signedAmount);
      return {
        matchId: row.id,
        status: row.status,
        matchClass: row.matchClass,
        paymentNumber: row.payment!.paymentNumber,
        transactionDate: txn.txnDate.toISOString().slice(0, 10),
        description: txn.description,
        reference: txn.reference,
        transactionAmount: (signed.cmp(Money.zero()) < 0
          ? Money.zero().sub(signed)
          : signed
        ).toString(),
        matchedAmount: row.matchedAmount
          ? Money.fromDecimal(row.matchedAmount).toString()
          : null,
        currency: txn.currency,
      };
    });
  }
}
