// The invoice questions of the chat: which invoices are meant, and the cards that answer.
// Read-only. A "submit" or "approve" question ends in a confirmation card at most; nothing
// changes until the person confirms it (actions/assistant-actions.service).
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { normalizeInvoiceNumber } from '../../common/normalize/identifiers';
import { DuplicateService } from '../../duplicates/duplicate.service';
import type { Reason } from '../../duplicates/scoring';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import { AssistantActionsService } from '../actions/assistant-actions.service';
import { ASSISTANT_HARD_MAX_INVOICES } from '../assistant.config';
import { AssistantResultsService } from '../assistant-results.service';
import type { AssistantInvoice } from '../assistant.types';
import type { Aspect } from '../detail/aspects';
import { InvoiceDetailService } from '../detail/invoice-detail.service';
import type { AssistantAction } from '../workflow/invoice-workflow';
import type { ChatCard, DataScope, DuplicateComparison } from './cards';
import { toCardRow } from './invoice-row';
import { vendorNamedIn } from '../search/lookups';

/** Comparisons are read one invoice at a time, so their number is limited. */
const MAX_COMPARED = 10;

export interface InvoiceQuestion {
  user: AuthUser;
  /** Ids of the current upload. */
  invoiceIds: string[];
  /** Invoice number or file name the person named, if any. */
  reference: string | undefined;
  /** The invoice "it" points at, when the message points back and names none. */
  selectedId?: string;
}

interface Subjects {
  scope: DataScope;
  invoices: AssistantInvoice[];
}

const text = (
  message: string,
  tone: 'info' | 'warning' = 'info',
): ChatCard => ({ type: 'text', text: message, tone });

const nameOf = (invoice: AssistantInvoice) =>
  invoice.invoiceNumber ?? invoice.fileName;

const list = (title: string, { scope, invoices }: Subjects): ChatCard => ({
  type: 'invoices',
  scope,
  title,
  invoices: invoices.map(toCardRow),
});

const matches = (invoice: AssistantInvoice, reference: string): boolean => {
  const wanted = reference.toLowerCase();
  const number = normalizeInvoiceNumber(reference);
  return (
    invoice.fileName.toLowerCase() === wanted ||
    (number !== '' &&
      invoice.invoiceNumber !== null &&
      normalizeInvoiceNumber(invoice.invoiceNumber) === number)
  );
};

@Injectable()
export class InvoiceCardsService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly results: AssistantResultsService,
    private readonly duplicates: DuplicateService,
    private readonly actions: AssistantActionsService,
    private readonly details: InvoiceDetailService,
  ) {}

  /** Everything about one invoice; several candidates are listed to choose from. */
  async detail(question: InvoiceQuestion, aspect: Aspect): Promise<ChatCard[]> {
    return this.answer(question, async (subjects) => {
      const [invoice, ...others] = subjects.invoices;
      if (others.length > 0) {
        return [
          text(
            question.reference
              ? `${subjects.invoices.length} invoices match "${question.reference}". Which one do you mean?`
              : 'Which invoice do you mean? Use its number.',
          ),
          list('Invoices', subjects),
        ];
      }
      const { matches } = await this.comparison(question.user, invoice);
      return [
        await this.details.card({
          user: question.user,
          invoice,
          scope:
            subjects.scope === 'current_upload'
              ? 'current_upload'
              : 'organization',
          aspect,
          duplicates: matches,
        }),
      ];
    });
  }

  async show(question: InvoiceQuestion): Promise<ChatCard[]> {
    return this.answer(question, (subjects) => {
      const several = question.reference && subjects.invoices.length > 1;
      return Promise.resolve([
        ...(several
          ? [
              text(
                `${subjects.invoices.length} invoices match "${question.reference}". Which one do you mean?`,
              ),
            ]
          : []),
        list('Invoices', subjects),
      ]);
    });
  }

  async whyReview(question: InvoiceQuestion): Promise<ChatCard[]> {
    return this.answer(question, (subjects) => {
      const waiting = subjects.invoices.filter(
        (invoice) => invoice.workflow.reviewReasons.length > 0,
      );
      if (waiting.length === 0) {
        const which =
          subjects.invoices.length === 1
            ? nameOf(subjects.invoices[0])
            : 'any of these invoices';
        return Promise.resolve([
          text(
            `I found nothing that needs checking on ${which}. "Needs review" also means an extracted invoice is waiting for a person: it stays until the invoice is approved.`,
          ),
          list('Invoices', subjects),
        ]);
      }
      return Promise.resolve([
        list('Why these need review', {
          scope: subjects.scope,
          invoices: waiting,
        }),
      ]);
    });
  }

  async compareDuplicates(question: InvoiceQuestion): Promise<ChatCard[]> {
    return this.answer(question, async (subjects) => {
      const flagged = subjects.invoices.filter(
        (invoice) => invoice.workflow.openDuplicates > 0,
      );
      if (flagged.length === 0) {
        return [text('No possible duplicate is recorded for these invoices.')];
      }
      const comparisons = await Promise.all(
        flagged
          .slice(0, MAX_COMPARED)
          .map((invoice) => this.comparison(question.user, invoice)),
      );
      const cards: ChatCard[] = [
        {
          type: 'duplicates',
          scope: subjects.scope,
          comparisons: eachPairOnce(comparisons),
        },
      ];
      if (flagged.length > MAX_COMPARED) {
        cards.push(
          text(
            `Only the first ${MAX_COMPARED} of ${flagged.length} invoices with a possible duplicate are compared here.`,
          ),
        );
      }
      return cards;
    });
  }

  /** One open invoice gets a confirmation card; otherwise the person picks from a list. */
  async act(
    question: InvoiceQuestion,
    action: AssistantAction,
  ): Promise<ChatCard[]> {
    return this.answer(question, async (subjects) => {
      const { invoices } = subjects;
      const open = invoices.filter(
        (invoice) => invoice.workflow[action].allowed,
      );
      if (invoices.length === 1 && open.length === 1) {
        const confirmation = await this.actions.propose(
          question.user,
          action,
          open[0].invoiceId,
        );
        return [{ type: 'confirmation', ...confirmation }];
      }
      const said = action === 'submit' ? 'submitted' : 'approved';
      if (invoices.length === 1) {
        return [
          text(
            `${nameOf(invoices[0])} cannot be ${said}: ${invoices[0].workflow[action].reason}.`,
            'warning',
          ),
          list('Invoices', subjects),
        ];
      }
      return [
        text(
          open.length === 0
            ? `None of these invoices can be ${said} right now. Each one says why.`
            : `${open.length} of ${invoices.length} can be ${said}. Choose one: each is confirmed on its own.`,
        ),
        list('Invoices', subjects),
      ];
    });
  }

  /** "it" after an answer that named several invoices: show them and ask. */
  async which(user: AuthUser, ids: string[]): Promise<ChatCard[]> {
    const invoices = await this.results.invoices(user, ids);
    return [
      text(
        'The last answer named several invoices. Which one do you mean? Use its number, or the buttons on its card.',
      ),
      list('Invoices', { scope: 'organization', invoices }),
    ];
  }

  /** The vendor of the invoice "it" points at; undefined unless exactly one is selected. */
  async vendorOf(user: AuthUser, ids: string[]): Promise<string | undefined> {
    if (ids.length !== 1) return undefined;
    const [invoice] = await this.results.invoices(user, ids);
    return invoice.vendorName ?? undefined;
  }

  /** The vendor of this organization the question names, if it names one. */
  vendorNamed(user: AuthUser, message: string): Promise<string | undefined> {
    return vendorNamedIn(this.tenant, user.organizationId, message);
  }

  /**
   * The invoices a bank question is about: the one named, else the one just shown. Empty
   * when neither settles on records.
   */
  async idsFor(
    question: InvoiceQuestion,
    selected: string[],
  ): Promise<string[]> {
    if (!question.reference) return selected.length === 1 ? selected : [];
    const { invoices } = await this.subjects(question);
    return invoices.map((invoice) => invoice.invoiceId);
  }

  private async answer(
    question: InvoiceQuestion,
    build: (subjects: Subjects) => Promise<ChatCard[]>,
  ): Promise<ChatCard[]> {
    const subjects = await this.subjects(question);
    if (subjects.invoices.length > 0) return build(subjects);
    return [
      text(
        question.reference
          ? `I found no invoice "${question.reference}" in your organization.`
          : 'Nothing has been uploaded in this chat yet. Add invoices, or name an invoice number.',
      ),
    ];
  }

  /** The current upload, narrowed to what was named; else the organization's records. */
  private async subjects({
    user,
    invoiceIds,
    reference,
    selectedId,
  }: InvoiceQuestion): Promise<Subjects> {
    if (selectedId) {
      return {
        scope: invoiceIds.includes(selectedId)
          ? 'current_upload'
          : 'organization',
        invoices: await this.results.invoices(user, [selectedId]),
      };
    }
    const current = invoiceIds.length
      ? await this.results.invoices(user, invoiceIds)
      : [];
    if (!reference) {
      return { scope: 'current_upload', invoices: current };
    }
    const named = current.filter((invoice) => matches(invoice, reference));
    if (named.length) return { scope: 'current_upload', invoices: named };

    const number = normalizeInvoiceNumber(reference);
    const found = number
      ? await this.tenant.forOrg(user.organizationId).invoice.findMany({
          where: { invoiceNumberNorm: number, deletedAt: null },
          select: { id: true },
          orderBy: { createdAt: 'desc' },
          take: ASSISTANT_HARD_MAX_INVOICES,
        })
      : [];
    return {
      scope: 'organization',
      invoices: found.length
        ? await this.results.invoices(
            user,
            found.map(({ id }) => id),
          )
        : [],
    };
  }

  private async comparison(
    user: AuthUser,
    invoice: AssistantInvoice,
  ): Promise<DuplicateComparison> {
    const found = await this.duplicates.list(
      user.organizationId,
      invoice.invoiceId,
    );
    return {
      subject: {
        ...toCardRow(invoice),
        invoiceDate: invoice.invoiceDate,
      },
      matches: onePerInvoice(
        found
          .filter((match) => match.decision !== 'DISMISSED')
          .map((match) => ({
            kind: match.kind,
            decision: match.decision,
            reasons: (match.reasons as unknown as Reason[]).map(
              (r) => r.detail,
            ),
            matched: {
              invoiceId: match.matched.id,
              invoiceNumber: match.matched.invoiceNumber,
              vendorName: match.matched.vendor?.name ?? null,
              currency: match.matched.currency,
              totalAmount: match.matched.totalAmount,
              invoiceDate: match.matched.invoiceDate,
            },
          })),
      ),
    };
  }
}

type Matches = DuplicateComparison['matches'];

/** An invoice matched in several ways is listed once, with every reason. */
function onePerInvoice(matches: Matches): Matches {
  const byId = new Map<string, Matches[number]>();
  for (const match of matches) {
    const first = byId.get(match.matched.invoiceId);
    byId.set(
      match.matched.invoiceId,
      first
        ? {
            ...first,
            reasons: [...new Set([...first.reasons, ...match.reasons])],
          }
        : match,
    );
  }
  return [...byId.values()];
}

/** When both invoices of a pair were asked about, the pair is shown once. */
function eachPairOnce(
  comparisons: DuplicateComparison[],
): DuplicateComparison[] {
  const shown = new Set<string>();
  return comparisons.flatMap(({ subject, matches }) => {
    const fresh = matches.filter(({ matched }) => {
      const pair = [subject.invoiceId, matched.invoiceId].sort().join(':');
      if (shown.has(pair)) return false;
      shown.add(pair);
      return true;
    });
    return fresh.length > 0 ? [{ subject, matches: fresh }] : [];
  });
}
