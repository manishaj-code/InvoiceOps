// Which sets of one vendor's invoices explain an amount, as they stand or less a
// configured deduction. Pure.
import { Money } from '../common/money/money';
import type { OpenInvoice } from './investigator.types';
import type { DeductionRule } from './rules';

export interface InvoiceSet {
  invoices: OpenInvoice[];
  rule: DeductionRule | null;
  /** Per invoice, in the order of `invoices`. */
  deductions: Money[];
}

export interface SearchResult {
  sets: InvoiceSet[];
  timedOut: boolean;
}

export interface SearchOptions {
  rules: readonly DeductionRule[];
  /** Every set must contain these (invoices the bank text names). */
  required: ReadonlySet<string>;
  maxInvoices: number;
  deadline: number;
  now: () => number;
}

const zeroes = (invoices: OpenInvoice[]) => invoices.map(() => Money.zero());

/** The deductions that make the set pay exactly `amount`, or null. */
export function applyRule(
  invoices: OpenInvoice[],
  amount: Money,
  rule: DeductionRule,
): Money[] | null {
  const owed = invoices.reduce(
    (sum, invoice) => sum.add(invoice.outstanding),
    Money.zero(),
  );
  const shortfall = owed.sub(amount);
  if (shortfall.cmp(Money.zero()) <= 0) return null;

  if (rule.type === 'UP_TO') {
    if (invoices[0].currency !== rule.currency) return null;
    if (shortfall.cmp(Money.parse(rule.maxAmount)) > 0) return null;
    // One charge for the whole payment, taken off the largest invoice.
    const largest = invoices.reduce(
      (best, invoice, index) =>
        invoice.outstanding.cmp(invoices[best].outstanding) > 0 ? index : best,
      0,
    );
    if (invoices[largest].outstanding.cmp(shortfall) <= 0) return null;
    const deductions = zeroes(invoices);
    deductions[largest] = shortfall;
    return deductions;
  }

  const deductions: Money[] = [];
  for (const invoice of invoices) {
    // A percentage of an invoice already part-settled could be taken twice.
    if (!invoice.outstanding.eq(invoice.total)) return null;
    const base = rule.appliesTo === 'TOTAL' ? invoice.total : invoice.beforeTax;
    if (!base) return null;
    const deduction = base.mul(rule.percent).mul('0.01').round();
    if (deduction.cmp(invoice.outstanding) >= 0) return null;
    deductions.push(deduction);
  }
  const total = deductions.reduce((sum, d) => sum.add(d), Money.zero());
  return total.eq(shortfall) ? deductions : null;
}

/** Every set of 1 to `maxInvoices` invoices of `pool` that explains `amount`. */
export function findSets(
  pool: OpenInvoice[],
  amount: Money,
  options: SearchOptions,
): SearchResult {
  const { rules, required, maxInvoices, deadline, now } = options;
  const sets: InvoiceSet[] = [];
  const chosen: OpenInvoice[] = [];
  let visited = 0;
  let timedOut = false;

  const consider = (sum: Money) => {
    const found = chosen.filter((invoice) => required.has(invoice.id)).length;
    if (found < required.size) return;
    if (sum.eq(amount)) {
      sets.push({
        invoices: [...chosen],
        rule: null,
        deductions: zeroes(chosen),
      });
      return;
    }
    if (sum.cmp(amount) < 0) return;
    for (const rule of rules) {
      const deductions = applyRule(chosen, amount, rule);
      if (deductions) {
        sets.push({ invoices: [...chosen], rule, deductions });
      }
    }
  };

  const extend = (start: number, sum: Money) => {
    for (let index = start; index < pool.length && !timedOut; index += 1) {
      visited += 1;
      if (visited % 500 === 0 && now() > deadline) {
        timedOut = true;
        return;
      }
      const invoice = pool[index];
      const next = sum.add(invoice.outstanding);
      chosen.push(invoice);
      consider(next);
      if (chosen.length < maxInvoices) extend(index + 1, next);
      chosen.pop();
    }
  };

  extend(0, Money.zero());
  return { sets, timedOut };
}
