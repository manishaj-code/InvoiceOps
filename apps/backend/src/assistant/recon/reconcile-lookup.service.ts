// Which records a reconcile request means: the invoices and the statement. Read-only and
// org-scoped.
import { Injectable } from '@nestjs/common';
import { AppException } from '../../common/exceptions/app.exception';
import { normalizeInvoiceNumber } from '../../common/normalize/identifiers';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { transactionNotFound } from '../../reconciliation/reconciliation.errors';
import type { ChatCard } from '../chat/cards';
import { InvoicePositions, type InvoicePosition } from './invoice-position';
import { ReconDataService, type StatementRows } from './recon-data.service';
import type { ReconcileRequest } from './reconcile-cards.service';
import { MAX_SPLIT } from './split';

/** Invoices with one number looked at to decide which is meant. */
const MAX_SHARED = 10;

const text = (message: string): ChatCard => ({
  type: 'text',
  tone: 'info',
  text: message,
});

const words = (status: string) => status.toLowerCase().replaceAll('_', ' ');

/** What tells two invoices with one number apart. */
const describe = (invoice: InvoicePosition) =>
  [
    invoice.vendorName ?? 'no vendor',
    `${invoice.currency ?? ''} ${invoice.total?.toString() ?? 'no total'}`.trim(),
    invoice.invoiceDate ?? 'no date',
    `approval: ${words(invoice.approvalStatus)}`,
    `payment: ${words(invoice.paymentStatus)}`,
  ].join(', ');

const whichOne = (code: string, invoices: InvoicePosition[]): ChatCard => ({
  type: 'text',
  tone: 'info',
  text: `Several invoices have the number "${code}" and I cannot tell which you mean. Open the one you mean, then ask about "it", or work on it on the Reconciliation screen.`,
  links: invoices.map((invoice) => ({
    label: describe(invoice),
    to: `/invoices/${invoice.id}`,
  })),
});

@Injectable()
export class ReconcileLookup {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly data: ReconDataService,
    private readonly positions: InvoicePositions,
  ) {}

  /**
   * The invoices meant: the named ones, else the one just shown. `applies` says whether the
   * request can act on an invoice; it settles a number that several invoices carry.
   */
  async invoices(
    { user, codes, selectedInvoiceIds }: ReconcileRequest,
    applies: (invoice: InvoicePosition) => boolean | Promise<boolean>,
  ): Promise<
    { invoices: InvoicePosition[]; notes: ChatCard[] } | { ask: ChatCard[] }
  > {
    if (codes.length === 0) {
      if (selectedInvoiceIds.length !== 1) return { invoices: [], notes: [] };
      const selected = await this.positions.load(
        user.organizationId,
        selectedInvoiceIds,
      );
      // An id of another organization is not quietly treated as "no invoice".
      if (selected.length === 0) {
        throw new AppException('NOT_FOUND', 'Invoice not found');
      }
      return { invoices: selected, notes: [] };
    }
    if (codes.length > MAX_SPLIT) {
      return { ask: [text(`Name at most ${MAX_SPLIT} invoices at a time.`)] };
    }
    const ids: string[] = [];
    const notes: ChatCard[] = [];
    for (const code of codes) {
      const number = normalizeInvoiceNumber(code);
      const rows = number
        ? await this.tenant.forOrg(user.organizationId).invoice.findMany({
            where: { invoiceNumberNorm: number, deletedAt: null },
            select: { id: true },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: MAX_SHARED,
          })
        : [];
      if (rows.length === 0) {
        return {
          ask: [text(`I found no invoice "${code}" in your organization.`)],
        };
      }
      if (rows.length === 1) {
        ids.push(rows[0].id);
        continue;
      }
      const shared = await this.positions.load(
        user.organizationId,
        rows.map((row) => row.id),
      );
      const fitting: InvoicePosition[] = [];
      for (const invoice of shared) {
        if (await applies(invoice)) fitting.push(invoice);
      }
      const shown = fitting.find((i) => selectedInvoiceIds.includes(i.id));
      const chosen = shown ?? (fitting.length === 1 ? fitting[0] : null);
      if (!chosen) {
        return { ask: [whichOne(code, fitting.length ? fitting : shared)] };
      }
      if (!shown) {
        notes.push(
          text(
            `${shared.length} invoices have the number "${code}". I used the only one this can apply to: ${describe(chosen)}.`,
          ),
        );
      }
      ids.push(chosen.id);
    }
    return {
      invoices: await this.positions.load(user.organizationId, [
        ...new Set(ids),
      ]),
      notes,
    };
  }

  async statement(request: ReconcileRequest): Promise<StatementRows | null> {
    const { organizationId } = request.user;
    const id =
      request.statementId ??
      (await this.data.latestStatementId(organizationId));
    return id ? this.data.load(organizationId, id) : null;
  }

  async statementOfMatch(
    { user }: ReconcileRequest,
    invoice: InvoicePosition,
  ): Promise<StatementRows | null> {
    const match = await this.tenant
      .forOrg(user.organizationId)
      .reconciliationMatch.findFirst({
        where: {
          status: 'CONFIRMED',
          payment: {
            allocations: {
              some: { invoiceId: invoice.id, reversedAt: null },
            },
          },
        },
        orderBy: [{ decidedAt: 'desc' }, { id: 'asc' }],
        select: { bankTransaction: { select: { statementId: true } } },
      });
    return match
      ? this.data.load(user.organizationId, match.bankTransaction.statementId)
      : null;
  }

  /** The row and its statement; an id of another organization answers 404. */
  async row(organizationId: string, transactionId: string) {
    const found = await this.tenant
      .forOrg(organizationId)
      .bankTransaction.findFirst({
        where: { id: transactionId },
        select: { statementId: true },
      });
    if (!found) throw transactionNotFound();
    const statement = await this.data.load(organizationId, found.statementId);
    const row = statement.rows.find((r) => r.transactionId === transactionId);
    if (!row) throw transactionNotFound();
    return { statement, row };
  }
}
