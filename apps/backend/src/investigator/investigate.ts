// The investigator's steps for one unmatched bank row. Each step runs only if the
// earlier ones did not settle it, and every step is written to the trace. Pure.
import { Money } from '../common/money/money';
import { MATCHING } from '../reconciliation/matching.config';
import {
  containsIdentifier,
  scoreCandidate,
  vendorTokens,
} from '../reconciliation/matching/score';
import type {
  Investigation,
  InvestigationInput,
  OpenInvoice,
  Proposal,
  TraceStep,
} from './investigator.types';
import {
  invoiceLabel,
  listed,
  partProposal,
  paymentProposal,
  setProposal,
} from './proposals';
import { findSets, InvoiceSet } from './search';

export const MAX_ANSWERS = 5;

type Outcome = TraceStep['outcome'];

export function investigate(input: InvestigationInput): Investigation {
  const { txn, limits } = input;
  const now = input.now ?? Date.now;
  const deadline = now() + limits.timeLimitMs;
  const money = (value: Money) => `${value.toString()} ${txn.currency}`;
  const trace: TraceStep[] = [];
  const note = (
    code: TraceStep['code'],
    outcome: Outcome,
    label: string,
    detail: string,
  ) => trace.push({ code, outcome, label, detail });

  const finish = (answers: Proposal[]): Investigation => {
    if (answers.length > MAX_ANSWERS) {
      note(
        'LIMIT',
        'LIMIT',
        'Too many answers',
        `${answers.length} answers fit; the first ${MAX_ANSWERS} are shown`,
      );
    }
    return {
      transactionId: txn.id,
      txnDate: txn.date,
      description: txn.description,
      reference: txn.reference,
      amount: txn.amount.toString(),
      currency: txn.currency,
      status: !answers.length
        ? 'NOT_EXPLAINED'
        : answers.length > 1
          ? 'AMBIGUOUS'
          : 'EXPLAINED',
      proposals: answers.slice(0, MAX_ANSWERS),
      trace,
      warnings: doublePaymentWarnings(input),
    };
  };

  // 1. A payment already recorded with this amount.
  const scored = input.payments
    .filter(
      (p) =>
        p.currency === txn.currency &&
        p.remaining.eq(txn.amount) &&
        !input.rejectedPaymentIds.has(p.id),
    )
    .map((p) => ({
      payment: p,
      score: scoreCandidate(txn, p, input.toleranceDays).score,
    }));
  if (scored.length) {
    const best = Math.max(...scored.map((s) => s.score));
    const top = scored.filter((s) => s.score === best);
    const others = scored.length - top.length;
    note(
      'PAYMENT',
      'FOUND',
      `Payment of ${money(txn.amount)}`,
      `${listed(top.map((s) => s.payment.paymentNumber ?? s.payment.id))} recorded and not matched` +
        (others ? `; ${others} other(s) of this amount fit less well` : ''),
    );
    return finish(top.map((s) => paymentProposal(txn, s.payment)));
  }
  const rejected = input.payments.filter(
    (p) =>
      input.rejectedPaymentIds.has(p.id) &&
      p.currency === txn.currency &&
      p.remaining.eq(txn.amount),
  );
  note(
    'PAYMENT',
    'NOT_FOUND',
    `Payment of ${money(txn.amount)}`,
    rejected.length
      ? `${listed(rejected.map((p) => p.paymentNumber ?? p.id))} has this amount but was rejected for this row`
      : 'None recorded',
  );

  // 2. Invoice numbers in the bank text.
  const open = input.invoices.filter((i) => i.currency === txn.currency);
  const text = `${txn.reference} ${txn.description}`;
  const quoted = open.filter((i) => isQuoted(text, i.number));
  note(
    'INVOICE_NUMBERS',
    quoted.length ? 'FOUND' : 'NOT_FOUND',
    'Invoice numbers in the bank text',
    quoted.length
      ? listed(quoted.map(invoiceLabel))
      : 'No open invoice number found',
  );

  // 3. The vendor: of the quoted invoices, else named in the text, else of an
  // invoice with exactly this amount.
  const named = unique(
    open.filter((i) => vendorTokens(text, i.vendorName).length > 0),
  );
  let vendorIds = unique(quoted);
  let vendorDetail = 'From the quoted invoices';
  if (!vendorIds.length) {
    vendorIds = named;
    vendorDetail = 'Named in the bank text';
  }
  if (!vendorIds.length) {
    vendorIds = unique(open.filter((i) => i.outstanding.eq(txn.amount)));
    vendorDetail =
      'Not named in the bank text; has an open invoice of this amount';
  }
  const names = vendorIds.map(
    (id) => open.find((i) => i.vendorId === id)!.vendorName,
  );
  note(
    'VENDOR',
    vendorIds.length ? 'FOUND' : 'NOT_FOUND',
    'Vendor',
    vendorIds.length
      ? `${listed(names)}. ${vendorDetail}`
      : 'No vendor named, and no open invoice has this amount',
  );

  const pools = vendorIds.map((vendorId) => {
    const all = open
      .filter((i) => i.vendorId === vendorId)
      .sort(
        (a, b) =>
          Number(quoted.includes(b)) - Number(quoted.includes(a)) ||
          (b.invoiceDate ?? '').localeCompare(a.invoiceDate ?? '') ||
          a.id.localeCompare(b.id),
      );
    if (all.length > limits.maxVendorInvoices) {
      note(
        'LIMIT',
        'LIMIT',
        'Search limit',
        `Only the ${limits.maxVendorInvoices} most recent of ${all.length} open invoices of ${all[0].vendorName} were searched`,
      );
    }
    return all.slice(0, limits.maxVendorInvoices);
  });
  if (quoted.length > limits.maxInvoices) {
    note(
      'LIMIT',
      'LIMIT',
      'Search limit',
      `The text quotes ${quoted.length} invoices; at most ${limits.maxInvoices} can be combined`,
    );
  }

  // 4 to 6. Sets of one vendor's invoices; a set must hold every quoted one.
  const sets: InvoiceSet[] = [];
  let timedOut = false;
  for (const pool of pools) {
    const required = new Set(
      pool.filter((i) => quoted.includes(i)).map((i) => i.id),
    );
    const result = findSets(pool, txn.amount, {
      rules: input.rules,
      required,
      maxInvoices: limits.maxInvoices,
      deadline,
      now,
    });
    sets.push(...result.sets);
    timedOut ||= result.timedOut;
  }
  if (timedOut) {
    note(
      'LIMIT',
      'LIMIT',
      'Time limit',
      'The search stopped early; other answers may exist',
    );
  }

  // The invoices the text names, taken together, come before any other set.
  const quotedOnly = sets.filter(
    (s) => quoted.length > 1 && s.invoices.length === quoted.length,
  );
  const exact = sets.filter((s) => !s.rule);
  const single = exact.filter((s) => s.invoices.length === 1);
  const combined = exact.filter((s) => s.invoices.length > 1);
  const deducted = sets.filter((s) => s.rule);
  const steps: [TraceStep['code'], string, InvoiceSet[], string][] = [
    [
      'SINGLE_INVOICE',
      'One open invoice of this amount',
      single,
      'None with this outstanding amount',
    ],
    [
      'COMBINED',
      `Two to ${limits.maxInvoices} invoices adding up`,
      combined,
      quotedTotal(quoted, txn.amount, money) ?? 'No set adds up to the amount',
    ],
    [
      'DEDUCTION',
      'The same, less a configured deduction',
      deducted,
      input.rules.length
        ? 'No configured deduction explains the difference'
        : 'No deduction rules are configured',
    ],
  ];

  if (quotedOnly.length) {
    const answers = quotedOnly.map((set) => setProposal(txn, set));
    note(
      quotedOnly[0].rule ? 'DEDUCTION' : 'COMBINED',
      'FOUND',
      'The quoted invoices together',
      answers.map((a) => a.summary).join(' '),
    );
    return finish(answers);
  }
  for (const [code, label, found, missing] of steps) {
    if (!found.length) {
      note(code, 'NOT_FOUND', label, missing);
      continue;
    }
    const answers = found.map((set) => setProposal(txn, set));
    note(code, 'FOUND', label, answers.map((a) => a.summary).join(' '));
    return finish(answers);
  }

  // 7. One quoted invoice and less money than it asks for.
  const [only] = quoted;
  if (quoted.length === 1 && txn.amount.cmp(only.outstanding) < 0) {
    note(
      'PART_PAYMENT',
      'FOUND',
      'Part payment',
      `${money(txn.amount)} of ${money(only.outstanding)} on ${invoiceLabel(only)}`,
    );
    return finish([partProposal(txn, only)]);
  }
  note(
    'PART_PAYMENT',
    'NOT_FOUND',
    'Part payment',
    'Needs exactly one quoted invoice larger than the amount',
  );
  return finish([]);
}

/**
 * The whole number (INV-1042, "inv 1042"), or its digits alone when the text also
 * carries the number's letters ("INV 1042 1051" quotes INV-1051).
 */
export function isQuoted(text: string, number: string | null): boolean {
  if (!number) return false;
  if (containsIdentifier(text, number)) return true;
  const parts = /^([A-Za-z]+)[^A-Za-z0-9]*(\d+)$/.exec(number.trim());
  if (!parts || parts[2].length < MATCHING.minIdentifierLength) return false;
  const words = text.toUpperCase().split(/[^A-Z0-9]+/);
  return (
    words.includes(parts[2]) &&
    words.some((word) => word.startsWith(parts[1].toUpperCase()))
  );
}

const unique = (invoices: OpenInvoice[]) => [
  ...new Set(invoices.map((i) => i.vendorId)),
];

function quotedTotal(
  quoted: OpenInvoice[],
  amount: Money,
  money: (value: Money) => string,
): string | null {
  if (quoted.length < 2) return null;
  const sum = quoted.reduce((s, i) => s.add(i.outstanding), Money.zero());
  const gap = sum.sub(amount);
  return gap.cmp(Money.zero()) > 0
    ? `The quoted invoices come to ${money(sum)}, ${money(gap)} more than paid`
    : `The quoted invoices come to ${money(sum)}`;
}

/** 8. The same amount was already matched: it may be paid twice. */
function doublePaymentWarnings(input: InvestigationInput): string[] {
  const { txn } = input;
  return input.earlier
    .filter((e) => e.currency === txn.currency && e.amount.eq(txn.amount))
    .slice(0, 3)
    .map(
      (e) =>
        `Possible double payment: ${e.paymentNumber}` +
        (e.vendorName ? ` to ${e.vendorName}` : '') +
        ` for the same amount is already matched to a bank row of ${e.bankDate}.`,
    );
}
