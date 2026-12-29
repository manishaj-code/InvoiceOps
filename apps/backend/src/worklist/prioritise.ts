// What a person should do next, and in which order. Pure. Submission and approval are
// judged by the assistant's workflow (the services' own gate), so a next step is never
// one the screen it leads to would refuse.
import {
  Actor,
  InvoiceWorkflow,
  workflowOf,
} from '../assistant/workflow/invoice-workflow';
import { Money } from '../common/money/money';
import { CAPABILITIES, Capability } from '../common/permissions';
import type {
  WorkBankGroup,
  WorkInvoice,
  WorkItem,
  WorkKind,
  WorkLevel,
} from './worklist.types';

export const DUE_SOON_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const may = (actor: Actor, capability: Capability) =>
  CAPABILITIES[capability].some((role) => role === actor.role);

interface Step {
  kind: WorkKind;
  level: WorkLevel;
  reason: string;
  nextStep: string;
  href?: string;
  /** Replaces the invoice total (what is still owed). */
  amount?: string | null;
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** Whole calendar days from `today` to `date`; negative when past. */
function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);
}

function due(left: number | null): string {
  if (left === null) return 'No due date';
  if (left < 0) return `Overdue by ${days(-left)}`;
  return left === 0 ? 'Due today' : `Due in ${days(left)}`;
}

/** An approved invoice: pay it once it is overdue, unless something is in the way. */
function payable(
  invoice: WorkInvoice,
  actor: Actor,
  left: number | null,
): Step | null {
  const owed = invoice.outstanding;
  if (left === null || left >= 0 || !may(actor, 'payment.write')) return null;
  if (!owed || Money.parse(owed).cmp(Money.zero()) <= 0) return null;
  const reason = `Approved, ${due(left).toLowerCase()}`;
  if (!invoice.vendorId) {
    return {
      kind: 'link_vendor',
      level: 1,
      reason: `${reason}. No vendor is linked, so it cannot be paid`,
      nextStep: 'Link the vendor',
      amount: owed,
    };
  }
  return {
    kind: 'record_payment',
    level: 1,
    reason,
    nextStep: 'Record payment',
    href: `/payments/new?invoiceId=${invoice.id}`,
    amount: owed,
  };
}

/** Submitted and waiting for an approver. */
function waiting(
  invoice: WorkInvoice,
  actor: Actor,
  left: number | null,
): Step | null {
  if (!may(actor, 'invoice.approve')) return null;
  const urgent = left !== null && left <= DUE_SOON_DAYS;
  const { approve } = workflowOf(invoice, actor);
  if (approve.allowed) {
    return {
      kind: 'approve',
      level: urgent ? 2 : 5,
      reason: `Waiting for approval. ${due(left)}`,
      nextStep: 'Approve or reject',
    };
  }
  const reason = `${approve.reason}. ${due(left)}`;
  const level = urgent ? 2 : 3;
  if (invoice.validationStatus === null && may(actor, 'invoice.correct')) {
    return { kind: 'run_checks', level, reason, nextStep: 'Run the checks' };
  }
  return {
    kind: 'approval_blocked',
    level,
    reason,
    nextStep:
      approve.code === 'SEGREGATION_OF_DUTIES'
        ? 'Ask another approver'
        : 'Open and decide',
  };
}

/** Not yet submitted (or rejected): the accountant's work. */
function preparing(
  invoice: WorkInvoice,
  actor: Actor,
  left: number | null,
): Step | null {
  if (!may(actor, 'invoice.submit')) return null;
  const urgent = left !== null && left <= DUE_SOON_DAYS;
  // Submitting runs the checks first, so a missing run does not block it.
  const subject = {
    ...invoice,
    validationStatus: invoice.validationStatus ?? ('VALID' as const),
  };
  const workflow: InvoiceWorkflow = workflowOf(subject, actor);
  const { submit, reviewReasons } = workflow;
  const state =
    invoice.approvalStatus === 'REJECTED' ? 'Rejected' : 'Not submitted';

  if (!submit.allowed && submit.code !== 'INVALID_STATE_TRANSITION') {
    return {
      kind: 'fix',
      level: urgent ? 2 : 3,
      reason: `${due(left)}. Cannot be submitted: ${reviewReasons[0] ?? submit.reason}`,
      nextStep: 'Fix the invoice',
    };
  }
  const unchecked =
    !submit.allowed || invoice.fields.some((field) => field.reviewRequired);
  const rejected = invoice.approvalStatus === 'REJECTED';
  // A rejected invoice is not offered for resubmission as it stands.
  if (urgent && !unchecked && !rejected) {
    return {
      kind: 'submit',
      level: 2,
      reason: `${state}. ${due(left)}`,
      nextStep: 'Submit for approval',
    };
  }
  return {
    kind: 'review',
    level: urgent ? 2 : 5,
    reason: `${state}. ${due(left)}`,
    nextStep: rejected ? 'Correct it' : 'Review',
  };
}

/** A copy a person has confirmed: it must not be paid. */
function confirmedCopy(invoice: WorkInvoice, actor: Actor): Step | null {
  const reason = 'Confirmed duplicate. Do not pay it';
  if (invoice.approvalStatus === 'APPROVED') {
    return may(actor, 'invoice.reopen')
      ? {
          kind: 'reopen_duplicate',
          level: 1,
          reason,
          nextStep: 'Reopen and reject',
        }
      : null;
  }
  const submitted =
    invoice.approvalStatus === 'PENDING' && invoice.reviewStatus === 'REVIEWED';
  return submitted && may(actor, 'invoice.approve')
    ? { kind: 'reject_duplicate', level: 5, reason, nextStep: 'Reject' }
    : null;
}

/** The one thing to do about an invoice: the first blocker, not every possibility. */
function stepFor(
  invoice: WorkInvoice,
  actor: Actor,
  today: string,
): Step | null {
  if (invoice.processingStatus === 'FAILED') {
    return may(actor, 'invoice.process')
      ? {
          kind: 'retry',
          level: 3,
          reason: invoice.error ?? 'Reading the document failed',
          nextStep: 'Retry reading',
          amount: null,
        }
      : null;
  }
  if (invoice.processingStatus !== 'SUCCEEDED') return null;
  if (
    invoice.paymentStatus !== 'UNPAID' &&
    invoice.paymentStatus !== 'PARTIALLY_PAID'
  ) {
    return null;
  }
  const decisions = invoice.duplicates.map((match) => match.decision);
  if (decisions.includes('CONFIRMED_DUPLICATE')) {
    return confirmedCopy(invoice, actor);
  }
  if (decisions.includes('PENDING') && may(actor, 'invoice.correct')) {
    return {
      kind: 'compare_duplicate',
      level: 1,
      reason: 'Looks like a duplicate of another invoice and is unpaid',
      nextStep: 'Compare and decide',
    };
  }
  const left = invoice.dueDate ? daysUntil(invoice.dueDate, today) : null;
  if (invoice.approvalStatus === 'APPROVED') {
    return payable(invoice, actor, left);
  }
  return invoice.approvalStatus === 'PENDING' &&
    invoice.reviewStatus === 'REVIEWED'
    ? waiting(invoice, actor, left)
    : preparing(invoice, actor, left);
}

function invoiceItem(
  invoice: WorkInvoice,
  actor: Actor,
  today: string,
): WorkItem | null {
  const step = stepFor(invoice, actor, today);
  if (!step) return null;
  const amount = step.amount === undefined ? invoice.total : step.amount;
  return {
    key: `invoice:${invoice.id}`,
    kind: step.kind,
    level: step.level,
    title:
      invoice.invoiceNumber ?? invoice.fileName ?? 'Invoice without a number',
    subtitle: invoice.vendorName,
    reason: step.reason,
    nextStep: step.nextStep,
    href: step.href ?? `/invoices/${invoice.id}`,
    amount,
    currency: amount === null ? null : invoice.currency,
    dueDate: invoice.dueDate,
    since: invoice.createdAt,
  };
}

function bankItem(group: WorkBankGroup): WorkItem {
  const rows = `${group.rows} bank ${group.rows === 1 ? 'row' : 'rows'}`;
  return {
    key: `bank:${group.statementId}:${group.currency}`,
    kind: 'reconcile',
    level: 4,
    title: `${rows} unmatched`,
    subtitle: group.statementName,
    reason: 'Money out with no confirmed payment',
    nextStep: 'Reconcile',
    href: `/reconciliation/${group.statementId}`,
    amount: group.amount,
    currency: group.currency,
    dueDate: null,
    since: group.oldest,
  };
}

/** Level, then the larger amount within a currency, then age. */
function byPriority(a: WorkItem, b: WorkItem): number {
  if (a.level !== b.level) return a.level - b.level;
  // Currencies are only grouped, never compared by amount; no currency goes last.
  if (a.currency !== b.currency) {
    if (!a.currency) return 1;
    if (!b.currency) return -1;
    return a.currency.localeCompare(b.currency);
  }
  if (a.amount !== b.amount) {
    if (a.amount === null) return 1;
    if (b.amount === null) return -1;
    const order = Money.parse(b.amount).cmp(Money.parse(a.amount));
    if (order !== 0) return order;
  }
  return a.since.localeCompare(b.since) || a.key.localeCompare(b.key);
}

export function prioritise(input: {
  invoices: readonly WorkInvoice[];
  bank: readonly WorkBankGroup[];
  actor: Actor;
  today: string;
}): WorkItem[] {
  const { invoices, bank, actor, today } = input;
  return [
    ...invoices.flatMap((invoice) => invoiceItem(invoice, actor, today) ?? []),
    ...(may(actor, 'recon.manage') ? bank.map(bankItem) : []),
  ].sort(byPriority);
}
