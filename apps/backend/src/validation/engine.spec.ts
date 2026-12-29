// TC-VAL-01…10 (docs/23) and the vectors of docs/13.
import { validate } from './engine';
import { gstinCheckCharacter, gstinError } from './gstin';
import type { FieldInput, RuleResult, ValidationInput } from './rules/types';

const GOOD_GSTIN = '27AAPFU0939F1ZV';

const field = (
  fieldKey: string,
  currentValue: string | null,
  extra: Partial<FieldInput> = {},
): FieldInput => ({
  fieldKey,
  currentValue,
  rawText: currentValue,
  confidence: '99',
  manual: false,
  reviewRequired: false,
  ...extra,
});

function invoice(extra: Partial<ValidationInput> = {}): ValidationInput {
  return {
    invoiceNumber: 'INV-1',
    invoiceDate: '2026-11-01',
    dueDate: '2026-12-01',
    currency: 'USD',
    subtotal: '5000.00',
    discount: null,
    taxableAmount: null,
    taxTotal: null,
    shipping: null,
    totalAmount: '5000.00',
    amountPaid: null,
    balanceDue: null,
    hasVendor: true,
    vendorCurrency: null,
    fields: [],
    lines: [
      {
        lineNo: 1,
        quantity: '40',
        unitPrice: '125.00',
        discount: null,
        lineTotal: '5000.00',
      },
    ],
    taxes: [],
    settings: {
      moneyScale: 2,
      roundingTolerance: '0.01',
      confidenceLow: 70,
      taxRegime: 'GENERIC',
      requireLineItems: false,
    },
    ...extra,
  };
}

const gstInvoice = (extra: Partial<ValidationInput> = {}) =>
  invoice({
    currency: 'INR',
    subtotal: '1000.00',
    taxableAmount: '1000.00',
    taxTotal: '180.00',
    totalAmount: '1180.00',
    lines: [],
    taxes: [
      { kind: 'CGST', rate: '9', amount: '90.00' },
      { kind: 'SGST', rate: '9', amount: '90.00' },
    ],
    settings: { ...invoice().settings, taxRegime: 'IN_GST' },
    ...extra,
  });

const oneLine = (lineTotal: string) => [{ ...invoice().lines[0], lineTotal }];

const of = (input: ValidationInput, code: string): RuleResult[] =>
  validate(input).results.filter((r) => r.code === code);
const statusOf = (input: ValidationInput, code: string) =>
  of(input, code).map((r) => r.status);

describe('validation engine', () => {
  it('TC-VAL-01: reconciling totals are VALID', () => {
    const outcome = validate(invoice());
    expect(outcome.status).toBe('VALID');
    expect(outcome.results.filter((r) => r.status === 'FAILED')).toEqual([]);
  });

  it('TC-VAL-02: one cent is within tolerance, two cents are not', () => {
    const input = (lineTotal: string) =>
      invoice({
        lines: oneLine(lineTotal),
        subtotal: lineTotal,
        totalAmount: lineTotal,
      });

    expect(statusOf(input('5000.01'), 'F001')).toEqual(['PASSED']);
    expect(statusOf(input('5000.02'), 'F001')).toEqual(['FAILED']);
  });

  it('TC-VAL-03: a wrong subtotal is an error with expected and actual', () => {
    const input = invoice({ subtotal: '5000.05', totalAmount: '5000.05' });

    expect(validate(input).status).toBe('INVALID');
    expect(of(input, 'F002')[0]).toMatchObject({
      status: 'FAILED',
      severity: 'ERROR',
      expected: '5000.00',
      actual: '5000.05',
    });
  });

  it('TC-VAL-04: CGST and SGST at 9% on 1000.00 are VALID', () => {
    expect(validate(gstInvoice()).status).toBe('VALID');
    expect(statusOf(gstInvoice(), 'T001')).toEqual(['PASSED', 'PASSED']);
  });

  it('checks IGST 18% and reports a wrong component amount', () => {
    const igst = (amount: string) =>
      gstInvoice({ taxes: [{ kind: 'IGST', rate: '18', amount }] });

    expect(statusOf(igst('180.00'), 'T001')).toEqual(['PASSED']);
    expect(of(igst('170.00'), 'T001')[0]).toMatchObject({
      status: 'FAILED',
      expected: '180.00',
      actual: '170.00',
    });
  });

  it('TC-VAL-05: IGST together with CGST is a warning', () => {
    const input = gstInvoice({
      taxes: [
        { kind: 'CGST', rate: null, amount: '90.00' },
        { kind: 'IGST', rate: null, amount: '90.00' },
      ],
    });

    expect(of(input, 'T002')[0]).toMatchObject({
      status: 'FAILED',
      severity: 'WARNING',
    });
    expect(validate(input).status).toBe('WARNING');
  });

  it('TC-VAL-06: GSTIN syntax and check character', () => {
    expect(gstinCheckCharacter(GOOD_GSTIN)).toBe('V');
    expect(gstinError(GOOD_GSTIN)).toBeNull();
    expect(gstinError('27AAPFU0939F1ZA')).toBe('has a wrong check character');
    expect(gstinError('27AAPFU0939F1Z')).toBe('must have 15 characters');
    expect(gstinError('45AAPFU0939F1ZV')).toBe('has an unknown state code');

    const input = gstInvoice({
      fields: [field('vendor.gstin', '27AAPFU0939F1ZA')],
    });
    expect(statusOf(input, 'T003')).toEqual(['FAILED']);
    expect(validate(input).status).toBe('WARNING');
  });

  it('hints at intra-state components from the two state codes', () => {
    const input = gstInvoice({
      fields: [
        field('vendor.gstin', GOOD_GSTIN),
        field('customer.gstin', GOOD_GSTIN),
      ],
    });

    expect(of(input, 'T004')[0]).toMatchObject({
      status: 'PASSED',
      severity: 'INFO',
      expected: 'CGST + SGST',
    });
  });

  it('TC-VAL-07: a rupee mark on a USD invoice is an error', () => {
    const input = invoice({
      fields: [field('amount.total', '5000.00', { rawText: '₹ 5,000.00' })],
    });

    expect(of(input, 'F007')[0]).toMatchObject({
      status: 'FAILED',
      expected: 'USD',
      actual: 'INR',
    });
  });

  it('compares the vendor currency and accepts a dollar sign for USD', () => {
    const printed = [
      field('amount.total', '5000.00', { rawText: '$5,000.00 USD' }),
    ];

    expect(statusOf(invoice({ fields: printed }), 'F007')).toEqual(['PASSED']);
    expect(statusOf(invoice({ vendorCurrency: 'INR' }), 'F007')).toEqual([
      'FAILED',
    ]);
  });

  it('a vendor in another currency warns and does not block', () => {
    const input = invoice({ vendorCurrency: 'INR' });

    expect(of(input, 'F007')[0]).toMatchObject({
      status: 'FAILED',
      severity: 'WARNING',
      expected: 'INR',
      actual: 'USD',
    });
    expect(validate(input).status).not.toBe('INVALID');
  });

  it('a contradicting printed mark still blocks, whatever the vendor uses', () => {
    const input = invoice({
      vendorCurrency: 'USD',
      fields: [field('amount.total', '5000.00', { rawText: '₹ 5,000.00' })],
    });

    expect(of(input, 'F007')[0]).toMatchObject({ severity: 'ERROR' });
    expect(validate(input).status).toBe('INVALID');
  });

  it('TC-VAL-08: a missing invoice number is M001', () => {
    const input = invoice({ invoiceNumber: null });

    expect(of(input, 'M001')[0]).toMatchObject({ status: 'FAILED' });
    expect(validate(input).status).toBe('INVALID');
  });

  it('TC-VAL-09: a null subtotal skips F002 instead of using zero', () => {
    const input = invoice({ subtotal: null });

    expect(statusOf(input, 'F002')).toEqual(['SKIPPED']);
    expect(statusOf(input, 'F005')).toEqual(['SKIPPED']);
    expect(validate(input).status).toBe('VALID');
  });

  it('TC-VAL-10: decimal and very large amounts stay exact', () => {
    const line = (lineNo: number, value: string) => ({
      lineNo,
      quantity: '1',
      unitPrice: value,
      discount: null,
      lineTotal: value,
    });
    const tenths = invoice({
      lines: [line(1, '0.10'), line(2, '0.20')],
      subtotal: '0.30',
      totalAmount: '0.30',
      settings: { ...invoice().settings, roundingTolerance: '0' },
    });
    expect(validate(tenths).status).toBe('VALID');

    const large = invoice({
      lines: [line(1, '1000000000000.01')],
      subtotal: '1000000000000.01',
      totalAmount: '1000000000000.04',
    });
    expect(of(large, 'F005')[0]).toMatchObject({
      status: 'FAILED',
      expected: '1000000000000.01',
      actual: '1000000000000.04',
    });
  });

  it('does not add shipping twice when the taxable amount includes it', () => {
    const base = {
      lines: [],
      subtotal: '100.00',
      shipping: '10.00',
      taxTotal: '11.00',
      totalAmount: '121.00',
    };
    const included = invoice({ ...base, taxableAmount: '110.00' });
    expect(statusOf(included, 'F003')).toEqual(['PASSED']);
    expect(statusOf(included, 'F005')).toEqual(['PASSED']);

    const excluded = invoice({ ...base, taxableAmount: '100.00' });
    expect(statusOf(excluded, 'F005')).toEqual(['PASSED']);
  });

  it('checks tax total, discount, balance, dates and the total sign', () => {
    const input = invoice({
      discount: '100.00',
      taxableAmount: '4800.00',
      taxTotal: '50.00',
      taxes: [{ kind: 'OTHER', rate: null, amount: '40.00' }],
      amountPaid: '1000.00',
      balanceDue: '1.00',
      dueDate: '2026-10-01',
      totalAmount: '0.00',
      fields: [field('invoice.date', null, { rawText: '31/31/2026' })],
    });

    for (const code of ['F003', 'F004', 'F006', 'F008', 'M007']) {
      expect([code, statusOf(input, code)]).toEqual([code, ['FAILED']]);
    }
    expect(statusOf({ ...input, invoiceDate: null }, 'D001')).toEqual([
      'FAILED',
    ]);
  });

  it('requires line items only when the organization does', () => {
    const none = invoice({ lines: [] });
    expect(statusOf(none, 'M006')).toEqual(['SKIPPED']);

    const required = invoice({
      lines: [],
      settings: { ...none.settings, requireLineItems: true },
    });
    expect(statusOf(required, 'M006')).toEqual(['FAILED']);
  });

  it('asks for review only when a mandatory value is uncertain', () => {
    const weak = (fieldKey: string, extra: Partial<FieldInput> = {}) =>
      invoice({
        fields: [field(fieldKey, 'x', { confidence: '40', ...extra })],
      });

    expect(validate(weak('vendor.name')).status).toBe('NEEDS_REVIEW');
    expect(validate(weak('vendor.phone')).status).toBe('WARNING');
    expect(validate(weak('vendor.name', { manual: true })).status).toBe(
      'VALID',
    );
    expect(validate(weak('vendor.name', { confidence: null })).status).toBe(
      'NEEDS_REVIEW',
    );
  });
});

describe('exact text from a PDF text layer', () => {
  const exact = (extra: Partial<FieldInput> = {}) =>
    invoice({
      fields: [
        field('vendor.name', 'x', {
          confidence: null,
          exactText: true,
          ...extra,
        }),
      ],
    });

  it('is not asked for a recognition confidence it cannot have', () => {
    expect(validate(exact()).status).toBe('VALID');
  });

  it('is still flagged when the reading itself is uncertain', () => {
    expect(validate(exact({ reviewRequired: true })).status).toBe(
      'NEEDS_REVIEW',
    );
  });

  it('keeps asking about a missing score on any other value', () => {
    expect(validate(exact({ exactText: false })).status).toBe('NEEDS_REVIEW');
    expect(validate(exact({ exactText: undefined })).status).toBe(
      'NEEDS_REVIEW',
    );
  });

  it('never excuses a low score', () => {
    expect(validate(exact({ confidence: '40' })).status).toBe('NEEDS_REVIEW');
  });
});

describe('a field a person has marked as reviewed', () => {
  const weak = (fieldKey: string, extra: Partial<FieldInput> = {}) =>
    invoice({
      fields: [field(fieldKey, 'x', { confidence: '40', ...extra })],
    });
  const r001 = (input: ValidationInput) =>
    validate(input).results.filter(
      (r) => r.code === 'R001' && r.status === 'FAILED',
    );

  it('is no longer flagged for a low score, a missing score or a reading flag', () => {
    expect(r001(weak('vendor.name'))).toHaveLength(1);
    expect(r001(weak('vendor.name', { reviewed: true }))).toHaveLength(0);
    expect(
      r001(weak('vendor.name', { confidence: null, reviewed: true })),
    ).toHaveLength(0);
    expect(
      r001(weak('vendor.phone', { reviewRequired: true, reviewed: true })),
    ).toHaveLength(0);
    expect(validate(weak('vendor.name', { reviewed: true })).status).toBe(
      'VALID',
    );
  });

  it('clears only the review warning, never another failure on the same field', () => {
    const input = gstInvoice({
      fields: [
        field('vendor.gstin', '27AAPFU0939F1ZX', {
          confidence: '40',
          reviewed: true,
        }),
      ],
    });
    const failed = validate(input).results.filter((r) => r.status === 'FAILED');
    expect(failed.map((r) => r.code)).toContain('T003');
    expect(failed.map((r) => r.code)).not.toContain('R001');
  });

  it('only exempts the fields that were reviewed', () => {
    const input = invoice({
      fields: [
        field('vendor.name', 'x', { confidence: '40', reviewed: true }),
        field('invoice.number', 'x', { confidence: '40' }),
      ],
    });
    expect(r001(input).map((r) => r.fieldKey)).toEqual(['invoice.number']);
  });
});
