// Builds what the assistant shows and exports for a set of invoices and an
// optional imported statement. Read-only and org-scoped; the proposals are
// computed on every call and are never stored.
import { Injectable } from '@nestjs/common';
import { TxnReconState } from '@prisma/client';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import { Money } from '../common/money/money';
import { CAPABILITIES } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  absoluteAmount,
  isoDate,
  toMatchTxn,
} from '../reconciliation/match-store';
import {
  AssistantDebit,
  AssistantInvoice,
  AssistantReconciliation,
  AssistantResults,
  STATEMENT_MISSING_MESSAGE,
} from './assistant.types';
import {
  INVOICE_SNAPSHOT_INCLUDE,
  toAssistantInvoice,
} from './invoice-snapshot';
import { alreadyMatched, loadConfirmedMatches } from './proposal/confirmed';
import {
  proposeInvoiceMatches,
  ProposalInvoice,
  ProposalResult,
} from './proposal/propose';

export interface LoadOptions {
  /** List every comparable debit, not just the proposed ones (the workbook). */
  allDebits?: boolean;
}

@Injectable()
export class AssistantResultsService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
  ) {}

  async load(
    user: AuthUser,
    invoiceIds: string[],
    statementId: string | undefined,
    options: LoadOptions = {},
  ): Promise<AssistantResults> {
    if (
      statementId &&
      !CAPABILITIES['recon.manage'].some((r) => r === user.role)
    ) {
      throw new AppException(
        'FORBIDDEN',
        'Your role cannot compare invoices with a bank statement',
      );
    }
    const invoices = await this.invoices(user, invoiceIds);
    const reconciliation = statementId
      ? await this.reconcile(user, statementId, invoices, options)
      : this.withoutStatement();
    return {
      allFinished: invoices.every((invoice) => invoice.finished),
      invoices,
      reconciliation,
    };
  }

  /** The invoices as the assistant shows them, in the order asked for. */
  async invoices(user: AuthUser, ids: string[]): Promise<AssistantInvoice[]> {
    const { organizationId, userId, role } = user;
    const [rows, organization] = await Promise.all([
      this.tenant.forOrg(organizationId).invoice.findMany({
        where: { id: { in: ids }, deletedAt: null },
        include: INVOICE_SNAPSHOT_INCLUDE,
      }),
      this.prisma.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { requireSegregation: true },
      }),
    ]);
    const actor = { userId, role, ...organization };
    const byId = new Map(rows.map((row) => [row.id, row]));
    // An id of another organization is indistinguishable from a missing one.
    if (ids.some((id) => !byId.has(id))) {
      throw new AppException('NOT_FOUND', 'Invoice not found');
    }
    return ids.map((id) => toAssistantInvoice(byId.get(id)!, actor));
  }

  private withoutStatement(): AssistantReconciliation {
    return {
      available: false,
      message: STATEMENT_MISSING_MESSAGE,
      statement: null,
      debitCount: 0,
      unassignedDebitCount: 0,
      debits: [],
    };
  }

  private async reconcile(
    user: AuthUser,
    statementId: string,
    invoices: AssistantInvoice[],
    options: LoadOptions,
  ): Promise<AssistantReconciliation> {
    const { organizationId } = user;
    const db = this.tenant.forOrg(organizationId);
    const statement = await db.bankStatement.findFirst({
      where: { id: statementId },
    });
    if (!statement) throw new AppException('NOT_FOUND', 'Statement not found');
    const [rows, organization] = await Promise.all([
      db.bankTransaction.findMany({
        where: { statementId, signedAmount: { lt: 0 } },
        orderBy: [{ txnDate: 'asc' }, { rowNumber: 'asc' }],
      }),
      this.prisma.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { dateToleranceDays: true },
      }),
    ]);

    // A debit already fully matched to a payment is not offered again.
    const open = rows.filter((row) => row.reconState !== TxnReconState.MATCHED);
    const debits = open.map((row) => toMatchTxn(row, absoluteAmount(row)));
    const confirmed = await loadConfirmedMatches(
      db,
      invoices.map((invoice) => invoice.invoiceId),
    );
    // A paid and matched invoice needs no proposal, and must not claim another debit.
    const comparable = invoices.filter(
      (invoice) =>
        invoice.displayStatus !== 'FAILED' &&
        invoice.finished &&
        !(invoice.paymentStatus === 'PAID' && confirmed.has(invoice.invoiceId)),
    );
    const result = proposeInvoiceMatches(
      comparable.map(toProposalInvoice),
      debits,
      organization.dateToleranceDays,
    );
    this.attach(invoices, result);
    for (const invoice of invoices) {
      const match = confirmed.get(invoice.invoiceId);
      if (match && !invoice.proposal?.bankTransactionId) {
        invoice.proposal = alreadyMatched(match, invoice.paymentStatus);
      }
    }

    const proposedDebit = new Map(
      invoices.flatMap((invoice) => {
        const debitId = invoice.proposal?.bankTransactionId;
        return debitId ? [[debitId, invoice.invoiceId] as const] : [];
      }),
    );
    const shown = options.allDebits
      ? rows
      : open.filter((row) => proposedDebit.has(row.id));
    return {
      available: true,
      message: null,
      statement: {
        id: statement.id,
        fileName: statement.fileName,
        importedRows: statement.importedRows,
        skippedRows: statement.skippedRows,
      },
      debitCount: open.length,
      unassignedDebitCount: result.unassignedDebitIds.length,
      debits: shown.map((row): AssistantDebit => ({
        id: row.id,
        date: isoDate(row.txnDate),
        description: row.description ?? '',
        reference: row.reference ?? '',
        amount: absoluteAmount(row).toString(),
        currency: row.currency,
        reconState: row.reconState,
        proposedInvoiceId: proposedDebit.get(row.id) ?? null,
      })),
    };
  }

  private attach(invoices: AssistantInvoice[], result: ProposalResult): void {
    const byInvoice = new Map(result.proposals.map((p) => [p.invoiceId, p]));
    for (const invoice of invoices) {
      const proposal = byInvoice.get(invoice.invoiceId);
      invoice.proposal = proposal
        ? {
            matchClass: proposal.matchClass,
            bankTransactionId: proposal.bankTransactionId,
            score: proposal.score,
            ambiguous: proposal.ambiguous,
            note: proposal.note,
            reasons: proposal.reasons,
          }
        : null;
    }
  }
}

function toProposalInvoice(invoice: AssistantInvoice): ProposalInvoice {
  return {
    id: invoice.invoiceId,
    invoiceNumber: invoice.invoiceNumber,
    vendorName: invoice.vendorName,
    currency: invoice.currency,
    total: invoice.totalAmount ? Money.parse(invoice.totalAmount) : null,
    dates: [invoice.invoiceDate, invoice.dueDate].filter(
      (date): date is string => date !== null,
    ),
  };
}
