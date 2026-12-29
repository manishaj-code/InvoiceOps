// Answers one chat message: read it (rules or model), run the matching read-only handler, and
// return cards built from real data. Nothing here writes to the database.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { AssistantResultsService } from '../assistant-results.service';
import { ReconCardsService } from '../recon/recon-cards.service';
import type { ChatRequestDto } from '../dto/chat.dto';
import { ASPECTS } from '../detail/aspects';
import { KpiCardsService } from '../kpi/kpi-cards.service';
import { readDetail } from '../kpi/kpi-detail';
import { isKpiIntent } from '../kpi/kpi.types';
import type { ChatCard, UploadStatusRow } from './cards';
import { GLOSSARY } from './glossary';
import {
  SUPPORTED_QUESTIONS,
  TERMS,
  type IntentName,
  type ParsedIntent,
} from './intents';
import { InterpreterService } from './interpreter/interpreter.service';
import type { Interpreted } from './interpreter/types';
import {
  InvoiceCardsService,
  type InvoiceQuestion,
} from './invoice-cards.service';
import { InvoiceSearchService } from '../search/invoice-search.service';
import { invoiceCodes, readQualifiers } from '../search/qualifiers';
import { ReconcileCardsService } from '../recon/reconcile-cards.service';
import { readSelectedQuestion, refersToInvoice } from '../search/references';
import { BankSearchService } from '../bank/bank-search.service';
import { BankRecordsService } from '../bank/bank-records.service';

export interface ChatReply {
  cards: ChatCard[];
  /** The intent that ran; null when the question was not understood or needs clarifying. */
  intent: IntentName | null;
  interpreter: Interpreted['interpreter'];
}

const NOTHING_UPLOADED =
  'Nothing has been uploaded in this chat yet. Add invoices and, if you have it, a bank statement CSV, and I will report on them.';

/** Said when no supported question fits: what the assistant can answer from, and that it will not guess. */
const UNSUPPORTED_TEXT =
  'I can only answer from the invoices, payments, vendors and bank statements in your InvoiceOps records, and I could not turn that question into a lookup there. I will not guess an answer. Try one of the questions below, or name the invoice, vendor or period you mean.';

const ABOUT_ONE_INVOICE: IntentName[] = [
  'show_invoices',
  'invoice_detail',
  'explain_review',
  'show_duplicates',
  'submit_invoice',
  'approve_invoice',
];
const TAKES_VENDOR: IntentName[] = [
  'find_invoices',
  'kpi_overdue',
  'kpi_outstanding',
  'kpi_invoice_totals',
  'kpi_paid',
  'kpi_expenses_by_vendor',
  'kpi_monthly_invoices',
  'kpi_monthly_payments',
  'kpi_compare',
];

const HELP_CARD: ChatCard = {
  type: 'help',
  title: 'You can ask me',
  questions: [...SUPPORTED_QUESTIONS],
};

@Injectable()
export class ChatService {
  constructor(
    private readonly interpreter: InterpreterService,
    private readonly results: AssistantResultsService,
    private readonly invoiceCards: InvoiceCardsService,
    private readonly reconCards: ReconCardsService,
    private readonly kpiCards: KpiCardsService,
    private readonly search: InvoiceSearchService,
    private readonly bankSearch: BankSearchService,
    private readonly bankRecords: BankRecordsService,
    private readonly reconcileCards: ReconcileCardsService,
  ) {}

  async reply(user: AuthUser, request: ChatRequestDto): Promise<ChatReply> {
    const context = request.context;
    const invoiceIds = context?.invoiceIds ?? [];

    const { reading, interpreter } = await this.interpreter.interpret({
      message: request.message,
      history: context?.history ?? [],
      entities: this.entities(invoiceIds.length, Boolean(context?.statementId)),
      previous: context?.kpi,
      previousSearch: context?.search,
      previousBankSearch: context?.bankSearch,
    });

    const notice: ChatCard[] = interpreter.notice
      ? [{ type: 'text', text: interpreter.notice, tone: 'warning' }]
      : [];

    switch (reading.kind) {
      case 'unsupported':
        return {
          intent: null,
          interpreter,
          cards: [
            ...notice,
            {
              type: 'text',
              text: UNSUPPORTED_TEXT,
              tone: 'info',
            },
            HELP_CARD,
          ],
        };
      case 'clarify':
        return {
          intent: null,
          interpreter,
          cards: [
            ...notice,
            {
              type: 'clarification',
              question: reading.question,
              choices: reading.choices,
            },
          ],
        };
      case 'intent': {
        const intent = this.aboutSelected(reading.intent, request);
        return {
          intent: intent.name,
          interpreter,
          cards: [...notice, ...(await this.answer(user, intent, request))],
        };
      }
    }
  }

  private entities(invoices: number, hasStatement: boolean): string[] {
    const labels: string[] = [];
    if (invoices > 0) {
      labels.push(
        `${invoices} invoice${invoices === 1 ? '' : 's'} in the current upload`,
      );
    }
    if (hasStatement) labels.push('a bank statement in the current upload');
    return labels;
  }

  /** "How much is outstanding?" right after one invoice is about that invoice. */
  private aboutSelected(
    intent: ParsedIntent,
    { message, context }: ChatRequestDto,
  ): ParsedIntent {
    const aspect = context?.selectedInvoiceIds?.length
      ? readSelectedQuestion(message)
      : null;
    return aspect ? { name: 'invoice_detail', params: { aspect } } : intent;
  }

  /** Fills in what "it" and "the same vendor" point at, or asks, then runs the intent. */
  private async answer(
    user: AuthUser,
    intent: ParsedIntent,
    { message, context }: ChatRequestDto,
  ): Promise<ChatCard[]> {
    const selected = context?.selectedInvoiceIds ?? [];
    let selectedId: string | undefined;
    if (intent.name === 'transaction_detail' && selected.length === 1) {
      selectedId = selected[0];
    }
    if (
      ABOUT_ONE_INVOICE.includes(intent.name) &&
      !intent.params.invoice &&
      (refersToInvoice(message) || readSelectedQuestion(message) !== null) &&
      selected.length > 0
    ) {
      if (selected.length > 1) {
        return this.invoiceCards.which(user, selected);
      }
      selectedId = selected[0];
    }

    let resolved = intent;
    if (
      TAKES_VENDOR.includes(intent.name) &&
      readQualifiers(message).sameVendor
    ) {
      const vendor =
        context?.search?.vendor ??
        context?.kpi?.vendor ??
        (await this.invoiceCards.vendorOf(user, selected));
      if (!vendor) {
        return [
          {
            type: 'clarification',
            question: 'Which vendor do you mean? Please name it.',
            choices: [],
          },
        ];
      }
      resolved = { ...intent, params: { ...intent.params, vendor } };
    } else if (TAKES_VENDOR.includes(intent.name) && !intent.params.vendor) {
      // A vendor the question names must narrow the figure, whichever words surround it; an
      // organization-wide total must never answer a question about one vendor.
      const named = await this.invoiceCards.vendorNamed(user, message);
      if (named) {
        resolved = { ...intent, params: { ...intent.params, vendor: named } };
      }
    }
    return this.run(user, resolved, message, context, selectedId);
  }

  /** The invoices come from the message itself, so a split keeps every one named. */
  private reconcile(
    user: AuthUser,
    intent: ParsedIntent,
    message: string,
    context: ChatRequestDto['context'],
  ): Promise<ChatCard[]> {
    const codes = invoiceCodes(message);
    const request = {
      user,
      codes: codes.length
        ? codes
        : intent.params.invoice
          ? [intent.params.invoice]
          : [],
      selectedInvoiceIds: context?.selectedInvoiceIds ?? [],
      transactionIds: context?.selectedTransactionIds ?? [],
      statementId: context?.statementId,
    };
    return intent.name === 'unmatch_transaction'
      ? this.reconcileCards.unmatch(request)
      : this.reconcileCards.reconcile(request);
  }

  private async run(
    user: AuthUser,
    intent: ParsedIntent,
    message: string,
    context: ChatRequestDto['context'],
    selectedId: string | undefined,
  ): Promise<ChatCard[]> {
    const invoiceIds = context?.invoiceIds ?? [];
    const statementId = context?.statementId;
    const question = {
      user,
      invoiceIds,
      reference: intent.params.invoice,
      selectedId,
    };
    if (isKpiIntent(intent.name)) {
      return this.kpiCards.answer(
        user,
        {
          ...intent.params,
          intent: intent.name,
          detail: readDetail(message, context?.kpi?.detail),
        },
        { invoiceIds, statementId },
      );
    }
    switch (intent.name) {
      case 'show_invoices':
        return this.invoiceCards.show(question);
      case 'invoice_detail':
        return this.invoiceCards.detail(
          question,
          ASPECTS.find((known) => known === intent.params.aspect) ?? 'overview',
        );
      case 'find_invoices':
        return this.search.search(user, intent.params, invoiceIds);
      case 'reconcile_transaction':
      case 'unmatch_transaction':
        return this.reconcile(user, intent, message, context);
      case 'find_transactions':
        return this.bankSearch.search(user, intent.params, statementId);
      case 'transaction_detail':
        return this.thatPayment(
          question,
          context?.selectedTransactionIds ?? [],
        );
      case 'same_reference':
        return this.bankRecords.sameReference(
          user,
          intent.params.invoice ? [] : (context?.selectedTransactionIds ?? []),
          await this.invoiceCards.idsFor(
            question,
            context?.selectedInvoiceIds ?? [],
          ),
          statementId,
        );
      case 'reconciliation_history':
        return this.bankRecords.history(
          user,
          statementId,
          intent.params.scope === 'current_upload',
        );
      case 'explain_review':
        return this.invoiceCards.whyReview(question);
      case 'show_duplicates':
        return this.invoiceCards.compareDuplicates(question);
      case 'submit_invoice':
        return this.invoiceCards.act(question, 'submit');
      case 'approve_invoice':
        return this.invoiceCards.act(question, 'approve');
      case 'show_reconciliation':
        return this.reconCards.show(user, statementId);
      case 'show_help':
        return [HELP_CARD];
      case 'explain_term':
        return [this.definition(intent.params.term)];
      case 'show_upload_status':
        return invoiceIds.length === 0
          ? [{ type: 'text', text: NOTHING_UPLOADED, tone: 'info' }]
          : [await this.uploadStatus(user, invoiceIds, statementId)];
      case 'download_excel':
        return invoiceIds.length === 0
          ? [{ type: 'text', text: NOTHING_UPLOADED, tone: 'info' }]
          : [await this.download(user, invoiceIds, statementId)];
    }
  }

  /** "That payment" is the bank row just shown, else the payment of the invoice just shown. */
  private thatPayment(
    question: InvoiceQuestion,
    transactionIds: string[],
  ): Promise<ChatCard[]> | ChatCard[] {
    if (transactionIds.length > 0) {
      return this.bankRecords.transaction(question.user, transactionIds);
    }
    if (question.selectedId || question.reference) {
      return this.invoiceCards.detail(question, 'payment');
    }
    return [
      {
        type: 'clarification',
        question:
          'Which payment do you mean? Show a bank transaction first, or name an invoice number.',
        choices: ['Show all transactions', 'Show my bank statement'],
      },
    ];
  }

  private definition(term: string | undefined): ChatCard {
    const key = TERMS.find((known) => known === term);
    if (!key) {
      // parseIntent already refuses an unknown term; this keeps the type honest.
      return { type: 'help', title: 'You can ask me', questions: [] };
    }
    const entry = GLOSSARY[key];
    return {
      type: 'definition',
      term: key,
      title: entry.title,
      definition: entry.definition,
      notes: entry.notes,
    };
  }

  private async uploadStatus(
    user: AuthUser,
    invoiceIds: string[],
    statementId: string | undefined,
  ): Promise<ChatCard> {
    const results = await this.results.load(user, invoiceIds, statementId);
    const { reconciliation } = results;
    const invoices: UploadStatusRow[] = results.invoices.map((invoice) => ({
      invoiceId: invoice.invoiceId,
      fileName: invoice.fileName,
      displayStatus: invoice.displayStatus,
      finished: invoice.finished,
      error: invoice.error,
      invoiceNumber: invoice.invoiceNumber,
      vendorName: invoice.vendorName,
      currency: invoice.currency,
      totalAmount: invoice.totalAmount,
      issueCount: invoice.issues.length,
    }));
    return {
      type: 'upload_status',
      scope: 'current_upload',
      allFinished: results.allFinished,
      invoices,
      statement: reconciliation.statement && {
        fileName: reconciliation.statement.fileName,
        importedRows: reconciliation.statement.importedRows,
        skippedRows: reconciliation.statement.skippedRows,
      },
      reconciliation: {
        available: reconciliation.available,
        message: reconciliation.message,
        debitCount: reconciliation.debitCount,
        unassignedDebitCount: reconciliation.unassignedDebitCount,
      },
    };
  }

  private async download(
    user: AuthUser,
    invoiceIds: string[],
    statementId: string | undefined,
  ): Promise<ChatCard> {
    const { allFinished } = await this.results.load(
      user,
      invoiceIds,
      statementId,
    );
    return allFinished
      ? {
          type: 'download',
          ready: true,
          message:
            'The Excel file with every extracted detail of this upload is ready.',
        }
      : {
          type: 'download',
          ready: false,
          message:
            'Extraction is still running. The file would be incomplete, so it is not offered yet.',
        };
  }
}
