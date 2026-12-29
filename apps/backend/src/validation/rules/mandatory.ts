// M001–M007, D001 and F008: presence, dates and the sign of the total.
import { failed, money, passed, skipped } from './helpers';
import type { Rule, RuleResult, ValidationInput } from './types';

const present = (
  code: string,
  fieldKey: string,
  label: string,
  found: boolean,
): RuleResult =>
  found
    ? passed(code, 'ERROR', `${label} is present`, { fieldKey })
    : failed(code, 'ERROR', `${label} is missing`, { fieldKey });

function hasVendorName(input: ValidationInput): boolean {
  const name = input.fields.find((f) => f.fieldKey === 'vendor.name');
  return input.hasVendor || Boolean(name?.currentValue?.trim());
}

export const mandatoryFields: Rule = (input) => [
  present('M001', 'invoice.number', 'Invoice number', !!input.invoiceNumber),
  present('M002', 'invoice.date', 'Invoice date', !!input.invoiceDate),
  present('M003', 'vendor.name', 'Vendor', hasVendorName(input)),
  present('M004', 'invoice.currency', 'Currency', !!input.currency),
  present('M005', 'amount.total', 'Total amount', input.totalAmount !== null),
];

export const lineItemsRequired: Rule = (input) => {
  if (!input.settings.requireLineItems) {
    return [skipped('M006', 'ERROR', 'Line items are not required')];
  }
  return [
    input.lines.length > 0
      ? passed('M006', 'ERROR', 'Line items are present')
      : failed('M006', 'ERROR', 'At least one line item is required'),
  ];
};

export const dueDateOrder: Rule = ({ invoiceDate, dueDate }) => {
  const fieldKey = 'invoice.dueDate';
  if (!invoiceDate || !dueDate) {
    return [skipped('M007', 'WARNING', 'Both dates are needed', { fieldKey })];
  }
  // ISO dates order correctly as strings.
  const ok = dueDate >= invoiceDate;
  return [
    (ok ? passed : failed)(
      'M007',
      'WARNING',
      ok
        ? 'Due date is not before the invoice date'
        : 'Due date is earlier than the invoice date',
      { fieldKey, expected: `>= ${invoiceDate}`, actual: dueDate },
    ),
  ];
};

/**
 * A printed date that could not be read. Ambiguous day/month order is settled
 * by the organization locale when the value is read (and flagged for R001).
 */
export const readableDates: Rule = (input) => {
  const dates = input.fields.filter(
    (f) =>
      (f.fieldKey === 'invoice.date' || f.fieldKey === 'invoice.dueDate') &&
      (f.rawText || f.currentValue),
  );
  if (dates.length === 0) {
    return [skipped('D001', 'ERROR', 'No date to read')];
  }
  return dates.map((field) => {
    const column =
      field.fieldKey === 'invoice.date' ? input.invoiceDate : input.dueDate;
    return column
      ? passed('D001', 'ERROR', 'Date is readable', {
          fieldKey: field.fieldKey,
        })
      : failed('D001', 'ERROR', 'Date could not be read unambiguously', {
          fieldKey: field.fieldKey,
          actual: field.currentValue ?? field.rawText ?? undefined,
        });
  });
};

export const positiveTotal: Rule = ({ totalAmount }) => {
  const fieldKey = 'amount.total';
  if (totalAmount === null) {
    return [skipped('F008', 'WARNING', 'No total amount', { fieldKey })];
  }
  const ok = money(totalAmount).cmp(money('0')) > 0;
  return [
    (ok ? passed : failed)(
      'F008',
      'WARNING',
      ok ? 'Total is positive' : 'Total is zero or negative',
      { fieldKey, actual: totalAmount },
    ),
  ];
};
