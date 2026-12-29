// T001–T004: tax arithmetic, and the GST checks that apply only to Indian GST
// invoices (regime IN_GST, or a GSTIN on the document).
import { gstinError, normalizeGstin } from '../gstin';
import {
  compare,
  documentTolerance,
  failed,
  money,
  optional,
  passed,
  skipped,
  within,
} from './helpers';
import type { Rule, TaxInput, ValidationInput } from './types';

export const taxRates: Rule = (input) => {
  // A base that had to be derived is weaker evidence than a stated one.
  const stated = input.taxableAmount !== null;
  const base = stated
    ? money(input.taxableAmount as string)
    : input.subtotal === null
      ? null
      : money(input.subtotal).sub(optional(input.discount));
  const severity = stated ? 'ERROR' : 'WARNING';
  const rated = input.taxes.filter((t) => t.rate !== null && t.amount !== null);
  if (!base || rated.length === 0) {
    return [
      skipped('T001', severity, 'A tax rate, amount and base are needed'),
    ];
  }
  return rated.map((tax) =>
    compare(
      'T001',
      severity,
      `${tax.kind} at ${tax.rate}%`,
      `tax.${tax.kind.toLowerCase()}`,
      base
        .mul(tax.rate as string)
        .mul('0.01')
        .round(input.settings.moneyScale),
      money(tax.amount as string),
      documentTolerance(input),
      input,
    ),
  );
};

const fieldValue = (input: ValidationInput, key: string) =>
  input.fields.find((f) => f.fieldKey === key)?.currentValue?.trim() || null;

const GSTIN_KEYS = ['vendor.gstin', 'customer.gstin'] as const;

export const gstApplies = (input: ValidationInput): boolean =>
  input.settings.taxRegime === 'IN_GST' ||
  GSTIN_KEYS.some((key) => fieldValue(input, key) !== null);

const notGst = (code: string, severity: 'WARNING' | 'INFO') =>
  skipped(code, severity, 'GST checks do not apply');

const charged = (taxes: TaxInput[], kind: string) =>
  taxes.find((t) => t.kind === kind);

export const gstComponents: Rule = (input) => {
  if (!gstApplies(input)) return [notGst('T002', 'WARNING')];
  const [cgst, sgst, igst] = ['CGST', 'SGST', 'IGST'].map((kind) =>
    charged(input.taxes, kind),
  );
  if (!cgst && !sgst && !igst) {
    return [skipped('T002', 'WARNING', 'No GST components')];
  }
  if (igst && (cgst || sgst)) {
    return [
      failed(
        'T002',
        'WARNING',
        'IGST is charged together with CGST/SGST; a supply is one or the other',
        { fieldKey: 'tax.igst' },
      ),
    ];
  }
  if (!igst && (!cgst || !sgst)) {
    return [
      failed('T002', 'WARNING', 'CGST and SGST must be charged together', {
        fieldKey: cgst ? 'tax.cgst' : 'tax.sgst',
      }),
    ];
  }
  if (cgst?.amount && sgst?.amount) {
    const equal = within(
      money(cgst.amount),
      money(sgst.amount),
      documentTolerance(input),
    );
    if (!equal) {
      return [
        failed('T002', 'WARNING', 'CGST and SGST differ', {
          fieldKey: 'tax.sgst',
          expected: cgst.amount,
          actual: sgst.amount,
        }),
      ];
    }
  }
  return [passed('T002', 'WARNING', 'GST components are consistent')];
};

export const gstinSyntax: Rule = (input) => {
  const present = GSTIN_KEYS.flatMap((fieldKey) => {
    const value = fieldValue(input, fieldKey);
    return value ? [{ fieldKey, value }] : [];
  });
  if (present.length === 0) {
    return [skipped('T003', 'WARNING', 'No GSTIN on the invoice')];
  }
  return present.map(({ fieldKey, value }) => {
    const error = gstinError(value);
    return error
      ? failed('T003', 'WARNING', `GSTIN ${error} (syntax check only)`, {
          fieldKey,
          actual: value,
        })
      : passed('T003', 'WARNING', 'GSTIN syntax is valid', { fieldKey });
  });
};

export const gstPlaceOfSupply: Rule = (input) => {
  if (!gstApplies(input)) return [notGst('T004', 'INFO')];
  const states = GSTIN_KEYS.map((key) => {
    const value = fieldValue(input, key);
    return value && !gstinError(value)
      ? normalizeGstin(value).slice(0, 2)
      : null;
  });
  if (states.includes(null)) {
    return [skipped('T004', 'INFO', 'Both GSTINs must be valid for a hint')];
  }
  const intra = states[0] === states[1];
  const expected = intra ? 'CGST + SGST' : 'IGST';
  const kinds = new Set(input.taxes.map((t) => t.kind));
  const matches = intra ? !kinds.has('IGST') : !kinds.has('CGST');
  return [
    (matches ? passed : failed)(
      'T004',
      'INFO',
      `${intra ? 'Same' : 'Different'} state codes suggest ${expected}`,
      { expected },
    ),
  ];
};
