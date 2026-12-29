// Reads one invoice into the plain shape the rules work on.
import { Prisma } from '@prisma/client';
import type {
  FieldInput,
  ValidationInput,
  ValidationSettings,
} from './rules/types';

export const VALIDATION_INCLUDE = {
  vendor: { select: { currency: true } },
  fields: true,
  lineItems: { orderBy: { lineNo: 'asc' } },
  taxes: true,
} satisfies Prisma.InvoiceInclude;

export type ValidationRow = Prisma.InvoiceGetPayload<{
  include: typeof VALIDATION_INCLUDE;
}>;

/** The origin recorded in a field's evidence JSON, if any. */
export function evidenceOrigin(evidence: Prisma.JsonValue): string | null {
  if (typeof evidence !== 'object' || evidence === null) return null;
  if (Array.isArray(evidence)) return null;
  const origin = evidence.origin;
  return typeof origin === 'string' ? origin : null;
}

const text = (value: Prisma.Decimal | null) =>
  value === null ? null : value.toFixed();

const day = (value: Date | null) =>
  value === null ? null : value.toISOString().slice(0, 10);

/** One stored field as the rules read it. Shared with "Mark as reviewed" (see rules/review.ts). */
export function toFieldInput(
  field: ValidationRow['fields'][number],
): FieldInput {
  return {
    fieldKey: field.fieldKey,
    currentValue: field.currentValue,
    rawText: field.rawText,
    confidence: text(field.confidence),
    manual: field.source === 'MANUAL' || field.correctedAt !== null,
    reviewRequired: field.reviewRequired,
    reviewed: field.reviewedAt !== null,
    exactText: evidenceOrigin(field.evidence) === 'TEXT_LAYER',
  };
}

export function toValidationInput(
  row: ValidationRow,
  settings: ValidationSettings,
): ValidationInput {
  return {
    invoiceNumber: row.invoiceNumber,
    invoiceDate: day(row.invoiceDate),
    dueDate: day(row.dueDate),
    currency: row.currency,
    subtotal: text(row.subtotal),
    discount: text(row.discount),
    taxableAmount: text(row.taxableAmount),
    taxTotal: text(row.taxTotal),
    shipping: text(row.shipping),
    totalAmount: text(row.totalAmount),
    amountPaid: text(row.amountPaidStated),
    balanceDue: text(row.balanceDueStated),
    hasVendor: row.vendorId !== null,
    vendorCurrency: row.vendor?.currency ?? null,
    fields: row.fields.map(toFieldInput),
    lines: row.lineItems.map((line) => ({
      lineNo: line.lineNo,
      quantity: text(line.quantity),
      unitPrice: text(line.unitPrice),
      discount: text(line.discount),
      lineTotal: text(line.lineTotal),
    })),
    taxes: row.taxes.map((tax) => ({
      kind: tax.kind,
      rate: text(tax.rate),
      amount: text(tax.amount),
    })),
    settings,
  };
}
