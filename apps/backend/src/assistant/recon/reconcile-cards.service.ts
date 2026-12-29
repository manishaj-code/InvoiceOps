// "Reconcile this with INV-1", "which invoice is this payment for", "split it" and "unmatch":
// works out which bank row and invoices are meant, or asks, and shows them. Read-only: every
// change starts from a button that asks for a confirmation card.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { Money } from '../../common/money/money';
import { normalizeInvoiceNumber } from '../../common/normalize/identifiers';
import { AppException } from '../../common/exceptions/app.exception';
import { canSeeBank, NO_BANK_ACCESS } from '../bank/bank-search.service';
import type { ChatCard } from '../chat/cards';
import { ambiguity, compareRow } from './comparison';
import {
  cannotRecord,
  InvoicePositions,
  numberOf,
  type InvoicePosition,
} from './invoice-position';
import type { StatementRows } from './recon-data.service';
import { ReconcileLookup } from './reconcile-lookup.service';
import type { ComparisonSplit, TransactionCardRow } from './recon.types';
import { splitAcross } from './split';
import { MAX_OPTIONS, positive } from './transaction-options';

/** Rows listed when the person has to say which one they mean. */
const MAX_ROWS = 10;

export interface ReconcileRequest {
  user: AuthUser;
  /** Invoice numbers named in the message, in order. */
  codes: string[];
  /** The invoice "it" points at, used when the message names none. */
  selectedInvoiceIds: string[];
  /** The bank rows the last answer showed. */
  transactionIds: string[];
  /** The statement of this chat; the latest one otherwise. */
  statementId: string | undefined;
}

const text = (
  message: string,
  tone: 'info' | 'warning' = 'info',
): ChatCard => ({ type: 'text', tone, text: message });

const ask = (question: string, choices: string[] = []): ChatCard => ({
  type: 'clarification',
  question,
  choices,
});

const SHOW_UNMATCHED = 'Show all unmatched transactions';

@Injectable()
export class ReconcileCardsService {
  constructor(
    private readonly lookup: ReconcileLookup,
    private readonly positions: InvoicePositions,
  ) {}

  async reconcile(request: ReconcileRequest): Promise<ChatCard[]> {
    if (!canSeeBank(request.user)) return [NO_BANK_ACCESS];
    const { transactionIds, user } = request;
    if (transactionIds.length > 1) return [this.whichRow()];
    const found = await this.lookup.invoices(
      request,
      (invoice) => !invoice.notPayable,
    );
    if ('ask' in found) return found.ask;
    const { invoices, notes } = found;

    if (transactionIds.length === 0) {
      return [...notes, ...(await this.rowsFor(request, invoices))];
    }
    const { statement, row } = await this.lookup.row(
      user.organizationId,
      transactionIds[0],
    );
    const cards =
      invoices.length > 1
        ? this.split(statement, row, invoices)
        : await this.compare(user, statement, row, invoices);
    return [...notes, ...cards];
  }

  async unmatch(request: ReconcileRequest): Promise<ChatCard[]> {
    if (!canSeeBank(request.user)) return [NO_BANK_ACCESS];
    const { transactionIds, user } = request;
    if (transactionIds.length > 1) return [this.whichRow()];
    if (transactionIds.length === 1 && request.codes.length === 0) {
      const { statement, row } = await this.lookup.row(
        user.organizationId,
        transactionIds[0],
      );
      return row.matched.length
        ? [this.rowsCard(statement, [row])]
        : [text('That bank row has no confirmed match to reverse.')];
    }
    const found = await this.lookup.invoices(
      request,
      async (invoice) =>
        (await this.lookup.statementOfMatch(request, invoice)) !== null,
    );
    if ('ask' in found) return found.ask;
    const [invoice] = found.invoices;
    if (!invoice) {
      return [
        ask(
          'Which match should be reversed? Show a bank row first, or name the invoice.',
          ['Show all transactions', 'Show the reconciliation history'],
        ),
      ];
    }
    const statement = await this.lookup.statementOfMatch(request, invoice);
    if (!statement) {
      return [
        text(`No confirmed bank match is linked to ${numberOf(invoice)}.`),
      ];
    }
    const rows = statement.rows.filter((row) =>
      row.matched.some((m) => this.appliedTo(m.invoiceNumbers, invoice)),
    );
    return [...found.notes, this.rowsCard(statement, rows)];
  }

  /** One row against the named invoice, or against the ones that could fit it. */
  private async compare(
    user: AuthUser,
    statement: StatementRows,
    row: TransactionCardRow,
    named: InvoicePosition[],
  ): Promise<ChatCard[]> {
    const view = statement.views.find((v) => v.id === row.transactionId)!;
    let invoices = named;
    if (invoices.length === 0) {
      const ids = [
        ...row.invoiceOptions.map((o) => o.invoiceId),
        // The invoices of the suggested and waiting payments.
        ...statement.payments
          .filter((p) =>
            [...row.suggestions, ...row.manualOptions].some(
              (o) => o.paymentId === p.id,
            ),
          )
          .flatMap((p) => p.invoices.map((i) => i.id)),
      ];
      invoices = await this.positions.load(
        user.organizationId,
        [...new Set(ids)].slice(0, MAX_OPTIONS),
      );
    }
    if (invoices.length === 0) {
      return [
        text(
          row.manualReason ??
            'No approved, unpaid invoice fits this bank row. Name an invoice number to compare them.',
        ),
        this.rowsCard(statement, [row]),
      ];
    }
    const candidates = invoices.map((invoice) =>
      compareRow(
        {
          view,
          payments: statement.payments,
          toleranceDays: statement.toleranceDays,
        },
        invoice,
      ),
    );
    const note = named.length === 0 ? ambiguity(candidates) : null;
    return [
      {
        type: 'comparison',
        statementId: statement.summary.statementId,
        transaction: row,
        candidates,
        split: null,
        notes: note ? [note] : [],
      },
    ];
  }

  private split(
    statement: StatementRows,
    row: TransactionCardRow,
    invoices: InvoicePosition[],
  ): ChatCard[] {
    const view = statement.views.find((v) => v.id === row.transactionId)!;
    const matched = new Set(row.matched.map((m) => m.paymentId));
    const payment = statement.payments.find(
      (p) => matched.has(p.id) && positive(p.unallocated),
    );
    const blocked = payment ? null : cannotRecord(view, statement.payments);
    if (blocked) {
      return [text(blocked, 'warning'), this.rowsCard(statement, [row])];
    }
    const currency = payment?.currency ?? row.currency;
    let split: ComparisonSplit;
    try {
      if (
        payment &&
        invoices.some((invoice) => invoice.vendorId !== payment.vendorId)
      ) {
        return [
          text(`${payment.paymentNumber} is for another vendor.`, 'warning'),
        ];
      }
      const { lines, leftover } = splitAcross(
        payment ? payment.unallocated : Money.parse(row.unmatchedAmount),
        currency,
        invoices,
      );
      split = {
        action: payment ? 'allocate' : 'record_payment',
        invoiceIds: lines.map((line) => line.invoice.id),
        paymentId: payment?.id ?? null,
        paymentNumber: payment?.paymentNumber ?? null,
        lines: lines.map(({ invoice, amount }) => ({
          invoiceNumber: invoice.invoiceNumber,
          outstanding: invoice.outstanding!.toString(),
          amount: amount.toString(),
        })),
        leftover: leftover.toString(),
      };
    } catch (error) {
      // A split that breaks a rule is an answer, not a failure of the chat.
      if (!(error instanceof AppException)) throw error;
      return [text(`${error.message}.`, 'warning')];
    }
    return [
      {
        type: 'comparison',
        statementId: statement.summary.statementId,
        transaction: row,
        candidates: invoices.map((invoice) => ({
          ...compareRow(
            {
              view,
              payments: statement.payments,
              toleranceDays: statement.toleranceDays,
            },
            invoice,
          ),
          // Only the split is offered, so one invoice is not paid by accident.
          canRecord: false,
          proposed: null,
          manualOptions: [],
          allocate: null,
        })),
        split,
        notes: [
          'Money is applied in the order you named the invoices, each up to what it owes.',
        ],
      },
    ];
  }

  /** No bank row in view: the open rows that could belong to the invoice. */
  private async rowsFor(
    request: ReconcileRequest,
    invoices: InvoicePosition[],
  ): Promise<ChatCard[]> {
    if (invoices.length === 0) {
      return [
        ask(
          'Which bank transaction do you mean? Show one first, or name an invoice number.',
          [SHOW_UNMATCHED],
        ),
      ];
    }
    const statement = await this.lookup.statement(request);
    if (!statement) {
      return [text('No bank statement has been imported yet.')];
    }
    const rows = statement.rows.filter((row) => {
      if (row.isCredit || !positive(Money.parse(row.unmatchedAmount))) {
        return false;
      }
      return invoices.some((invoice) => this.concerns(row, invoice));
    });
    const names = invoices.map(numberOf).join(', ');
    if (rows.length === 0) {
      return [
        text(
          `No open bank row of ${statement.summary.fileName} fits ${names}. Show the unmatched transactions, then use Show on the row you mean.`,
        ),
      ];
    }
    if (rows.length === 1) {
      return invoices.length > 1
        ? this.split(statement, rows[0], invoices)
        : this.compare(request.user, statement, rows[0], invoices);
    }
    return [
      text(
        `${rows.length} bank rows could belong to ${names}. Which one do you mean? Nothing is chosen for you.`,
      ),
      this.rowsCard(statement, rows),
    ];
  }

  private concerns(row: TransactionCardRow, invoice: InvoicePosition): boolean {
    const number = normalizeInvoiceNumber(invoice.invoiceNumber ?? '');
    const quoted =
      number !== '' &&
      normalizeInvoiceNumber(`${row.description} ${row.reference}`).includes(
        number,
      );
    return (
      quoted ||
      row.invoiceOptions.some((o) => o.invoiceId === invoice.id) ||
      row.manualOptions.some((o) => this.appliedTo(o.invoiceNumbers, invoice))
    );
  }

  private appliedTo(numbers: string[], invoice: InvoicePosition): boolean {
    return (
      invoice.invoiceNumber !== null && numbers.includes(invoice.invoiceNumber)
    );
  }

  private whichRow(): ChatCard {
    return ask(
      'The last answer showed several bank rows. Which one do you mean? Use the Show button on its row, or give its reference.',
    );
  }

  private rowsCard(
    statement: StatementRows,
    rows: TransactionCardRow[],
  ): ChatCard {
    return {
      type: 'transactions',
      scope: 'organization',
      statementId: statement.summary.statementId,
      total: rows.length,
      transactions: rows.slice(0, MAX_ROWS),
    };
  }
}
