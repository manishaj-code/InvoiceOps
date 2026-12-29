// The explanation of one bank row: what was found, by how much it differs and
// what to do next. Pure: the query service supplies the rows.
import { Money } from '../../common/money/money';
import {
  classify,
  dayDifference,
  MatchPayment,
  MatchTxn,
  scoreCandidate,
} from '../matching/score';
import type { TransactionView } from '../reconciliation.views';
import { categorize, FindingCode, strongest } from './category';

export interface Finding {
  code: FindingCode;
  title: string;
  reason: string;
  action: string;
  /** Size of the amount difference; the reason says which side is larger. */
  difference: string | null;
  /** Days between the bank row and the payment it is compared with. */
  dayGap: number | null;
}

export interface UnmatchedContext {
  /** Recorded payments with money not yet matched, in the row's currency. */
  payments: MatchPayment[];
  rejected: ReadonlySet<string>;
  /** Payments whose confirmed match with this row was later reversed. */
  reversed?: ReadonlySet<string>;
  matchingRun: boolean;
}

const TITLES: Record<FindingCode, string> = {
  EXACT: 'Exact match',
  LIKELY: 'Likely match',
  PARTIAL: 'Partial payment',
  AMOUNT_MISMATCH: 'Amount mismatch',
  DATE_MISMATCH: 'Date mismatch',
  MULTIPLE_CANDIDATES: 'Several possible matches',
  DUPLICATE: 'Possible duplicate',
  UNMATCHED: 'Unmatched',
  MISSING_INVOICE: 'Missing invoice',
  MATCHED: 'Matched',
  MONEY_IN: 'Money in',
};

type Match = TransactionView['matches'][number];

const signalsOf = (match: Match) =>
  (match.reasons as { signal: string }[]).map((reason) => reason.signal);

const noteOf = (match: Match, signal: string) =>
  (match.reasons as { signal: string; detail: string }[]).find(
    (reason) => reason.signal === signal,
  )?.detail;

export function findingCandidates(
  view: TransactionView,
  toleranceDays: number,
) {
  return view.matches.map((match) => ({
    match,
    status: match.status,
    matchClass: match.matchClass,
    score: Number(match.score),
    signals: signalsOf(match),
    withinTolerance:
      !match.payment ||
      dayDifference(view.txnDate, match.payment.paymentDate) <= toleranceDays,
    withoutInvoice: !!match.payment && match.payment.invoices.length === 0,
  }));
}

/** Why no payment is suggested for an open debit. */
export function explainUnmatched(
  txn: MatchTxn,
  context: UnmatchedContext,
  toleranceDays: number,
): { reason: string; action: string } {
  const open = context.payments.filter(
    (payment) =>
      payment.currency === txn.currency &&
      payment.remaining.cmp(Money.zero()) > 0,
  );
  const amount = `${txn.amount.toString()} ${txn.currency}`;
  const foreign = context.payments.find(
    (payment) =>
      payment.currency !== txn.currency && payment.remaining.eq(txn.amount),
  );
  if (foreign && !open.some((payment) => payment.remaining.eq(txn.amount))) {
    return {
      reason: `${label(foreign)} has the same amount but is in ${foreign.currency}, and this row was imported as ${txn.currency}. Different currencies are never matched.`,
      action: `If this statement is really in ${foreign.currency}, delete it and import the file again with ${foreign.currency} as its currency.`,
    };
  }
  if (!open.length) {
    return {
      reason: `No recorded ${txn.currency} payment is waiting to be matched.`,
      action: 'Record the payment from this row.',
    };
  }
  const allowed = open.filter((payment) => !context.rejected.has(payment.id));
  const suggestable = allowed.find(
    (payment) =>
      classify(scoreCandidate(txn, payment, toleranceDays)) !== 'UNMATCHED',
  );
  if (suggestable) {
    if (context.reversed?.has(suggestable.id)) {
      return {
        reason: `The match with ${suggestable.paymentNumber} was reversed.`,
        action:
          'Match the right payment by hand, or run matching again to have suggestions rebuilt.',
      };
    }
    return {
      reason: context.matchingRun
        ? `${suggestable.paymentNumber} could match but was recorded or changed after the last matching run.`
        : 'Matching has not been run on this statement.',
      action: 'Run matching again.',
    };
  }
  const same = open.filter((payment) => payment.remaining.eq(txn.amount));
  const near = same.find((payment) => !context.rejected.has(payment.id));
  if (near) {
    return {
      reason: `${near.paymentNumber} has the same amount, but the bank text names neither its reference, invoice nor vendor and it is ${dayDifference(txn.date, near.date)} day(s) away (tolerance ${toleranceDays}).`,
      action: 'Check the payment, then match it by hand if it is the same one.',
    };
  }
  if (same.length) {
    return {
      reason: `${same[0].paymentNumber} has the same amount, but it was rejected for this row.`,
      action: 'Match another payment or record one from this row.',
    };
  }
  const closest = [...allowed]
    .sort(
      (a, b) =>
        difference(txn.amount, a.remaining).cmp(
          difference(txn.amount, b.remaining),
        ) || dayDifference(txn.date, a.date) - dayDifference(txn.date, b.date),
    )
    .slice(0, CLOSEST_SHOWN)
    .map((payment) => describe(txn, payment));
  return {
    reason:
      `No open payment is ${amount}, and a different amount is only suggested when the bank text quotes its reference or invoice number.` +
      (closest.length ? ` Closest: ${closest.join('; ')}.` : ''),
    action:
      'Matching compares bank rows with recorded payments, not invoices: if this invoice has no payment yet, record it from this row. Otherwise match by hand.',
  };
}

const CLOSEST_SHOWN = 3;

/** A payment as a person would recognise it: number, vendor and invoice. */
function label(payment: MatchPayment): string {
  const invoices = payment.invoiceNumbers.length
    ? `invoice ${payment.invoiceNumbers.join(', ')}`
    : 'no invoice';
  return `${payment.paymentNumber} (${payment.vendorName ?? 'no vendor'}, ${invoices})`;
}

/** One payment beside the row it was not matched to. */
function describe(txn: MatchTxn, payment: MatchPayment): string {
  const gap = difference(txn.amount, payment.remaining).toString();
  const side = payment.remaining.cmp(txn.amount) > 0 ? 'more' : 'less';
  return `${label(payment)}: ${payment.remaining.toString()} ${txn.currency} open, ${gap} ${side} than this row, ${dayDifference(txn.date, payment.date)} day(s) apart`;
}

function difference(a: Money | string, b: Money | string): Money {
  const gap = Money.parse(String(a)).sub(Money.parse(String(b)));
  return gap.cmp(Money.zero()) < 0 ? Money.zero().sub(gap) : gap;
}

export function findingFor(
  view: TransactionView,
  toleranceDays: number,
  unmatched: UnmatchedContext,
): Finding {
  const candidates = findingCandidates(view, toleranceDays);
  const code = categorize({
    signedAmount: { toFixed: () => view.signedAmount },
    reconState: view.reconState,
    matches: candidates,
  });
  const best = strongest(candidates)?.match;
  const confirmed = view.matches.filter((m) => m.status === 'CONFIRMED');
  const paid = confirmed.flatMap((m) => m.payment?.paymentNumber ?? []);
  const payment = best?.payment ?? confirmed[0]?.payment ?? null;
  const open = view.unmatchedAmount;
  const money = (value: string) => `${value} ${view.currency}`;

  // How far the row's open amount is from the suggested payment's.
  const gap =
    best?.payment && code !== 'DUPLICATE'
      ? difference(open, best.payment.unmatchedAmount)
      : null;
  const larger =
    best?.payment &&
    Money.parse(open).cmp(Money.parse(best.payment.unmatchedAmount)) > 0;

  const finding = (
    reason: string,
    action: string,
    amount: Money | string | null = null,
  ): Finding => ({
    code,
    title: TITLES[code],
    reason,
    action,
    difference:
      amount === null || String(amount) === '0.00' ? null : amount.toString(),
    dayGap: payment ? dayDifference(view.txnDate, payment.paymentDate) : null,
  });

  switch (code) {
    case 'MONEY_IN':
      return finding(
        'Money received is never matched to a vendor invoice.',
        'Review it against your own records.',
      );
    case 'MATCHED':
      return finding(
        `Matched in full to ${paid.join(', ')}.`,
        'No action needed.',
      );
    case 'MISSING_INVOICE':
      return finding(
        `${paid.join(', ')} is matched to this row but is not applied to any invoice.`,
        'Open the payment and allocate it to its invoice.',
      );
    case 'PARTIAL':
      if (confirmed.length) {
        return finding(
          `${money(view.matchedAmount)} of this row is matched; ${money(open)} is not.`,
          'Match another payment, or record one for the rest.',
          open,
        );
      }
      return finding(
        `The bank row is ${money(String(gap))} less than the open amount of ${payment!.paymentNumber}.`,
        'Confirm it as a part payment, or reject the suggestion.',
        gap,
      );
    case 'AMOUNT_MISMATCH':
      return finding(
        `The bank row is ${money(String(gap))} more than the open amount of ${payment!.paymentNumber}.`,
        'Check the amount. Confirm to match that part, then record or match the rest; otherwise reject.',
        gap,
      );
    case 'DATE_MISMATCH':
      return finding(
        `${payment!.paymentNumber} is dated ${dayDifference(view.txnDate, payment!.paymentDate)} day(s) from this row (tolerance ${toleranceDays}).`,
        'Check it is the same payment, then confirm or reject.',
        gap,
      );
    case 'MULTIPLE_CANDIDATES':
      return finding(
        `${noteOf(best!, 'ambiguous')}.`,
        'Compare the candidates, confirm the right one and reject the others.',
        gap,
      );
    case 'DUPLICATE':
      return finding(
        `${noteOf(best!, 'duplicate') ?? 'This looks like a payment made twice'}.`,
        'Check with the bank or vendor before confirming anything.',
      );
    case 'EXACT':
      return finding(
        `The bank text quotes the reference of ${payment!.paymentNumber} and the amounts are equal.`,
        'Confirm the match.',
      );
    case 'LIKELY': {
      const combined = noteOf(best!, 'combined');
      return finding(
        combined
          ? `${combined}.`
          : `${payment!.paymentNumber} has ${gap && String(gap) !== '0.00' ? `an open amount ${larger ? 'smaller' : 'larger'} by ${money(String(gap))}` : 'the same amount'}; no payment reference confirms it.`,
        'Review the comparison, then confirm or reject.',
        gap,
      );
    }
    case 'UNMATCHED': {
      const why = explainUnmatched(
        {
          id: view.id,
          date: view.txnDate,
          amount: Money.parse(open),
          currency: view.currency,
          description: view.description ?? '',
          reference: view.reference ?? '',
        },
        unmatched,
        toleranceDays,
      );
      return finding(why.reason, why.action, open);
    }
  }
}
