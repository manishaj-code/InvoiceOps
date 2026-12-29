// Pure mapping from field values to Invoice columns and tax components. A value
// that is missing or not of the column's type projects as null, never as zero.
import { Prisma } from '@prisma/client';
import { Money } from '../../common/money/money';
import { normalizeInvoiceNumber } from '../../common/normalize/identifiers';

export interface ProjectedField {
  fieldKey: string;
  currentValue: string | null;
  rawText: string | null;
  page: number | null;
  bbox: Prisma.JsonValue;
  confidence: Prisma.Decimal | null;
}

const AMOUNT = /^-?\d{1,16}(\.\d{1,2})?$/;
const RATE = /^-?\d{1,5}(\.\d{1,4})?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const amount = (value: string | null) =>
  value !== null && AMOUNT.test(value) ? Money.parse(value).toString() : null;

function date(value: string | null): Date | null {
  if (value === null || !ISO_DATE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return parsed.toJSON()?.startsWith(value) ? parsed : null;
}

const currency = (value: string | null) =>
  value !== null && /^[A-Z]{3}$/.test(value) ? value : null;

export function projectColumns(fields: ProjectedField[]) {
  const values = new Map(fields.map((f) => [f.fieldKey, f.currentValue]));
  const get = (key: string) => values.get(key)?.trim() || null;
  const invoiceNumber = get('invoice.number');
  return {
    invoiceNumber,
    invoiceNumberNorm: invoiceNumber
      ? normalizeInvoiceNumber(invoiceNumber) || null
      : null,
    invoiceDate: date(get('invoice.date')),
    dueDate: date(get('invoice.dueDate')),
    currency: currency(get('invoice.currency')),
    poNumber: get('invoice.poNumber'),
    paymentTerms: get('invoice.paymentTerms'),
    invoiceType: get('invoice.type'),
    subtotal: amount(get('amount.subtotal')),
    discount: amount(get('amount.discount')),
    taxableAmount: amount(get('amount.taxable')),
    taxTotal: amount(get('amount.taxTotal')),
    shipping: amount(get('amount.shipping')),
    totalAmount: amount(get('amount.total')),
    amountPaidStated: amount(get('amount.paid')),
    balanceDueStated: amount(get('amount.balanceDue')),
  };
}

const TAX_KINDS = ['cgst', 'sgst', 'igst', 'vat', 'other'] as const;

export function projectTaxes(fields: ProjectedField[]) {
  const byKey = new Map(fields.map((f) => [f.fieldKey, f]));
  // "Tax (8%)" names no component: its rate is kept as the other-tax rate, and the document's
  // tax total is that tax's amount, unless a named component already states an amount.
  const componentStated = TAX_KINDS.some((kind) => byKey.has(`tax.${kind}`));
  return TAX_KINDS.flatMap((kind) => {
    const stated =
      byKey.get(`tax.${kind}`) ??
      (kind === 'other' && !componentStated && byKey.has('tax.other.rate')
        ? byKey.get('amount.taxTotal')
        : undefined);
    const rateField = byKey.get(`tax.${kind}.rate`);
    const source = stated ?? rateField;
    if (!source) return [];
    const rate = rateField?.currentValue ?? null;
    return [
      {
        kind: kind.toUpperCase(),
        label: null,
        rate: rate !== null && RATE.test(rate) ? rate : null,
        amount: amount(stated?.currentValue ?? null),
        page: source.page,
        bbox: (source.bbox ?? Prisma.DbNull) as Prisma.InputJsonValue,
        confidence: source.confidence,
      },
    ];
  });
}
