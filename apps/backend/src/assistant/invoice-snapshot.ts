// Reads one invoice the way the assistant shows and exports it. Values come from
// the stored extraction and corrections; nothing is derived or filled in here.
import {
  Prisma,
  ProcessingStatus,
  type ValidationStatus,
} from '@prisma/client';
import { Money } from '../common/money/money';
import { invoiceDisplayStatus } from '../invoices/display-status';
import type { RuleResult } from '../validation/rules/types';
import type {
  AssistantField,
  AssistantInvoice,
  AssistantLine,
} from './assistant.types';
import { workflowOf, type Actor } from './workflow/invoice-workflow';

export const INVOICE_SNAPSHOT_INCLUDE = {
  document: { select: { fileName: true } },
  vendor: { select: { name: true } },
  fields: { orderBy: { fieldKey: 'asc' } },
  lineItems: { orderBy: { lineNo: 'asc' } },
  validations: { orderBy: { runAt: 'desc' }, take: 1 },
  jobs: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { lastError: true },
  },
  duplicatesAsSubject: {
    where: { matchedInvoice: { deletedAt: null } },
    select: { matchedInvoiceId: true, kind: true, decision: true },
  },
  duplicatesAsMatch: {
    where: { invoice: { deletedAt: null } },
    select: { invoiceId: true, decision: true },
  },
} satisfies Prisma.InvoiceInclude;

export type InvoiceSnapshotRow = Prisma.InvoiceGetPayload<{
  include: typeof INVOICE_SNAPSHOT_INCLUDE;
}>;

type Decimalish = { toFixed(): string } | null;

const money = (value: Decimalish): string | null =>
  value ? Money.fromDecimal(value).toString() : null;

// Quantities and rates keep their stored precision; they are not money.
const plain = (value: Decimalish): string | null =>
  value ? value.toFixed() : null;

const day = (value: Date | null): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

const FINISHED: readonly ProcessingStatus[] = [
  ProcessingStatus.SUCCEEDED,
  ProcessingStatus.FAILED,
];

function toField(field: InvoiceSnapshotRow['fields'][number]): AssistantField {
  return {
    fieldKey: field.fieldKey,
    value: field.currentValue,
    rawText: field.rawText,
    confidence: field.confidence ? field.confidence.toFixed(2) : null,
    reviewRequired: field.reviewRequired,
    source: field.source,
    page: field.page,
  };
}

function toLine(line: InvoiceSnapshotRow['lineItems'][number]): AssistantLine {
  return {
    lineNo: line.lineNo,
    description: line.description,
    quantity: plain(line.quantity),
    unit: line.unit,
    unitPrice: plain(line.unitPrice),
    discount: money(line.discount),
    taxRate: plain(line.taxRate),
    taxAmount: money(line.taxAmount),
    lineTotal: money(line.lineTotal),
    reviewRequired: line.reviewRequired,
  };
}

function toWorkflow(
  row: InvoiceSnapshotRow,
  validationStatus: ValidationStatus | null,
  issues: RuleResult[],
  error: string | null,
  actor: Actor,
) {
  return workflowOf(
    {
      processingStatus: row.processingStatus,
      reviewStatus: row.reviewStatus,
      approvalStatus: row.approvalStatus,
      submittedById: row.submittedById,
      validationStatus,
      duplicates: row.duplicatesAsSubject,
      matchedBy: row.duplicatesAsMatch,
      fields: row.fields,
      lines: row.lineItems,
      issues,
      error,
    },
    actor,
  );
}

export function toAssistantInvoice(
  row: InvoiceSnapshotRow,
  actor: Actor,
): AssistantInvoice {
  const failed = row.processingStatus === ProcessingStatus.FAILED;
  const validation = row.validations[0];
  const results = (validation?.results ?? []) as unknown as RuleResult[];
  const issues = results.filter((result) => result.status === 'FAILED');
  // `lastError` is already written for users (contracts §9).
  const error = failed
    ? (row.jobs[0]?.lastError ?? 'Processing failed unexpectedly')
    : null;
  return {
    invoiceId: row.id,
    fileName: row.document?.fileName ?? 'Unknown file',
    displayStatus: invoiceDisplayStatus(row),
    finished: FINISHED.includes(row.processingStatus),
    error,
    invoiceNumber: row.invoiceNumber,
    vendorName: row.vendor?.name ?? null,
    invoiceDate: day(row.invoiceDate),
    dueDate: day(row.dueDate),
    currency: row.currency,
    subtotal: money(row.subtotal),
    taxTotal: money(row.taxTotal),
    totalAmount: money(row.totalAmount),
    paymentStatus: row.paymentStatus,
    validationStatus: validation?.status ?? null,
    issues,
    fields: row.fields.map(toField),
    lines: row.lineItems.map(toLine),
    proposal: null,
    workflow: toWorkflow(row, validation?.status ?? null, issues, error, actor),
  };
}
