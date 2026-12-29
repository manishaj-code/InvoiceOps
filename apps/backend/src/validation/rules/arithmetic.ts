// F001–F006: the amounts on the invoice must agree with each other. A rule with
// a missing required input is SKIPPED. Discount and shipping are optional parts
// of a sum: when the invoice states none, none is applied.
import { Money } from '../../common/money/money';
import {
  compare,
  documentTolerance,
  lineTolerance,
  money,
  optional,
  skipped,
  sum,
  within,
} from './helpers';
import type { Rule, TaxInput, ValidationInput } from './types';

const complete = (values: (string | null)[]): values is string[] =>
  values.every((value) => value !== null);

export const lineTotals: Rule = (input) => {
  if (input.lines.length === 0) {
    return [skipped('F001', 'ERROR', 'No line items')];
  }
  return input.lines.map((line) => {
    const fieldKey = `lineItems.${line.lineNo}.lineTotal`;
    const { quantity, unitPrice, lineTotal } = line;
    if (quantity === null || unitPrice === null || lineTotal === null) {
      return skipped(
        'F001',
        'ERROR',
        `Line ${line.lineNo}: quantity, unit price and total are needed`,
        { fieldKey },
      );
    }
    const expected = money(unitPrice)
      .mul(quantity)
      .sub(optional(line.discount))
      .round(input.settings.moneyScale);
    return compare(
      'F001',
      'ERROR',
      `Line ${line.lineNo} total`,
      fieldKey,
      expected,
      money(lineTotal),
      lineTolerance(input),
      input,
    );
  });
};

export const subtotalMatchesLines: Rule = (input) => {
  const fieldKey = 'amount.subtotal';
  const totals = input.lines.map((line) => line.lineTotal);
  if (input.subtotal === null || totals.length === 0 || !complete(totals)) {
    return [
      skipped('F002', 'ERROR', 'Subtotal and every line total are needed', {
        fieldKey,
      }),
    ];
  }
  return [
    compare(
      'F002',
      'ERROR',
      'Sum of line totals',
      fieldKey,
      sum(totals),
      money(input.subtotal),
      documentTolerance(input),
      input,
    ),
  ];
};

const discountedSubtotal = (input: ValidationInput): Money | null =>
  input.subtotal === null
    ? null
    : money(input.subtotal).sub(optional(input.discount));

/** True when the stated taxable amount already contains the shipping charge. */
function taxableIncludesShipping(input: ValidationInput): boolean {
  const net = discountedSubtotal(input);
  if (!net || input.shipping === null || input.taxableAmount === null) {
    return false;
  }
  const taxable = money(input.taxableAmount);
  const tolerance = documentTolerance(input);
  return (
    !within(net, taxable, tolerance) &&
    within(net.add(money(input.shipping)), taxable, tolerance)
  );
}

export const taxableAmountCheck: Rule = (input) => {
  const fieldKey = 'amount.taxable';
  const net = discountedSubtotal(input);
  if (!net || input.taxableAmount === null) {
    return [
      skipped('F003', 'ERROR', 'Subtotal and taxable amount are needed', {
        fieldKey,
      }),
    ];
  }
  // Both shipping treatments are common, so either one reconciles.
  const expected = taxableIncludesShipping(input)
    ? net.add(optional(input.shipping))
    : net;
  return [
    compare(
      'F003',
      'ERROR',
      'Taxable amount',
      fieldKey,
      expected,
      money(input.taxableAmount),
      documentTolerance(input),
      input,
    ),
  ];
};

const taxAmounts = (taxes: TaxInput[]) => taxes.map((tax) => tax.amount);

export const taxTotalCheck: Rule = (input) => {
  const fieldKey = 'amount.taxTotal';
  const amounts = taxAmounts(input.taxes);
  if (input.taxTotal === null || amounts.length === 0 || !complete(amounts)) {
    return [
      skipped('F004', 'ERROR', 'Tax total and every tax amount are needed', {
        fieldKey,
      }),
    ];
  }
  return [
    compare(
      'F004',
      'ERROR',
      'Sum of tax components',
      fieldKey,
      sum(amounts),
      money(input.taxTotal),
      documentTolerance(input),
      input,
    ),
  ];
};

/** The stated tax total, else the components; null when an amount is unknown. */
function statedTax(input: ValidationInput): Money | null {
  if (input.taxTotal !== null) return money(input.taxTotal);
  const amounts = taxAmounts(input.taxes);
  return complete(amounts) ? sum(amounts) : null;
}

export const grandTotalCheck: Rule = (input) => {
  const fieldKey = 'amount.total';
  const base =
    input.taxableAmount === null
      ? discountedSubtotal(input)
      : money(input.taxableAmount);
  const tax = statedTax(input);
  if (!base || !tax || input.totalAmount === null) {
    return [
      skipped('F005', 'ERROR', 'Base amount, tax and total are needed', {
        fieldKey,
      }),
    ];
  }
  const shipping = taxableIncludesShipping(input)
    ? Money.zero()
    : optional(input.shipping);
  return [
    compare(
      'F005',
      'ERROR',
      'Total amount',
      fieldKey,
      base.add(tax).add(shipping),
      money(input.totalAmount),
      documentTolerance(input),
      input,
    ),
  ];
};

export const balanceDueCheck: Rule = (input) => {
  const fieldKey = 'amount.balanceDue';
  const { totalAmount, amountPaid, balanceDue } = input;
  if (totalAmount === null || amountPaid === null || balanceDue === null) {
    return [
      skipped('F006', 'WARNING', 'Total, paid and balance due are needed', {
        fieldKey,
      }),
    ];
  }
  return [
    compare(
      'F006',
      'WARNING',
      'Balance due',
      fieldKey,
      money(totalAmount).sub(money(amountPaid)),
      money(balanceDue),
      documentTolerance(input),
      input,
    ),
  ];
};
