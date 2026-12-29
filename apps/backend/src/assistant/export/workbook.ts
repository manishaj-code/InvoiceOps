// The Excel file the assistant hands back: every extracted detail, plus the
// reconciliation proposal when a statement was given. Money stays a decimal
// string, like the reports; text is made safe against spreadsheet formulas.
import ExcelJS from 'exceljs';
import { MatchClass } from '@prisma/client';
import { cell, totalsOf } from '../../reports/report-output';
import type { ReportColumn, ReportRow } from '../../reports/report.types';
import type { AssistantInvoice, AssistantResults } from '../assistant.types';

const col = (
  key: string,
  label: string,
  type: ReportColumn['type'] = 'text',
): ReportColumn => ({ key, label, type });

export const MATCH_LABEL: Record<MatchClass, string> = {
  [MatchClass.EXACT_MATCH]: 'Exact match',
  [MatchClass.PROBABLE_MATCH]: 'Probable match',
  [MatchClass.PARTIAL_MATCH]: 'Partial: debit is smaller',
  [MatchClass.AMOUNT_MISMATCH]: 'Amount differs',
  [MatchClass.UNMATCHED]: 'No match found',
  // The proposal never produces this class; the record stays total.
  [MatchClass.POSSIBLE_DUPLICATE_PAYMENT]: 'Possible duplicate payment',
};

const INVOICE_COLUMNS = [
  col('file', 'File'),
  col('status', 'Status'),
  col('invoiceNumber', 'Invoice number'),
  col('vendor', 'Vendor'),
  col('invoiceDate', 'Invoice date', 'date'),
  col('dueDate', 'Due date', 'date'),
  col('currency', 'Currency'),
  col('subtotal', 'Subtotal', 'money'),
  col('taxTotal', 'Tax total', 'money'),
  col('totalAmount', 'Total', 'money'),
  col('validation', 'Validation'),
  col('issues', 'Validation issues', 'number'),
  col('needsReview', 'Needs review'),
  col('error', 'Extraction error'),
];

const FIELD_COLUMNS = [
  col('file', 'File'),
  col('invoiceNumber', 'Invoice number'),
  col('fieldKey', 'Field'),
  col('value', 'Value'),
  col('rawText', 'Text on document'),
  col('confidence', 'Confidence (0-100)'),
  col('reviewRequired', 'Needs review'),
  col('source', 'Source'),
  col('page', 'Page', 'number'),
];

const LINE_COLUMNS = [
  col('file', 'File'),
  col('invoiceNumber', 'Invoice number'),
  col('lineNo', 'Line', 'number'),
  col('description', 'Description'),
  col('quantity', 'Quantity'),
  col('unit', 'Unit'),
  col('unitPrice', 'Unit price'),
  col('discount', 'Discount', 'money'),
  col('taxRate', 'Tax rate'),
  col('taxAmount', 'Tax amount', 'money'),
  col('lineTotal', 'Line total', 'money'),
  col('reviewRequired', 'Needs review'),
];

const ISSUE_COLUMNS = [
  col('file', 'File'),
  col('invoiceNumber', 'Invoice number'),
  col('severity', 'Severity'),
  col('code', 'Rule'),
  col('message', 'Message'),
  col('fieldKey', 'Field'),
  col('expected', 'Expected'),
  col('actual', 'Actual'),
];

const RECON_COLUMNS = [
  col('file', 'File'),
  col('invoiceNumber', 'Invoice number'),
  col('vendor', 'Vendor'),
  col('currency', 'Currency'),
  col('totalAmount', 'Invoice total', 'money'),
  col('proposal', 'Proposal'),
  col('bankDate', 'Bank date', 'date'),
  col('bankDescription', 'Bank description'),
  col('bankAmount', 'Bank amount', 'money'),
  col('score', 'Score', 'number'),
  col('note', 'Note'),
];

const DEBIT_COLUMNS = [
  col('date', 'Date', 'date'),
  col('description', 'Description'),
  col('reference', 'Reference'),
  col('amount', 'Amount', 'money'),
  col('currency', 'Currency'),
  col('state', 'State in InvoiceOps'),
  col('proposedInvoice', 'Proposed invoice'),
];

const yesNo = (value: boolean) => (value ? 'Yes' : 'No');

function needsReview(invoice: AssistantInvoice): boolean {
  return (
    invoice.displayStatus === 'NEEDS_REVIEW' ||
    invoice.fields.some((field) => field.reviewRequired) ||
    invoice.lines.some((line) => line.reviewRequired)
  );
}

const identity = (invoice: AssistantInvoice) => ({
  file: invoice.fileName,
  invoiceNumber: invoice.invoiceNumber,
});

function addTable(
  workbook: ExcelJS.Workbook,
  name: string,
  columns: readonly ReportColumn[],
  rows: readonly ReportRow[],
): void {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = columns.map((column) => ({
    header: column.label,
    key: column.key,
    width: column.type === 'text' ? 26 : 16,
    style:
      column.type === 'money'
        ? { alignment: { horizontal: 'right' as const } }
        : {},
  }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  for (const row of rows) {
    sheet.addRow(columns.map((column) => cell(row[column.key])));
  }
}

function addSummary(
  workbook: ExcelJS.Workbook,
  results: AssistantResults,
  at: Date,
) {
  const { invoices, reconciliation } = results;
  const failed = invoices.filter((i) => i.displayStatus === 'FAILED');
  const count = (match: MatchClass) =>
    invoices.filter(
      (i) => !i.proposal?.confirmed && i.proposal?.matchClass === match,
    ).length;
  const confirmed = invoices.filter((i) => i.proposal?.confirmed).length;
  const rows: [string, string | number][] = [
    ['Generated (UTC)', at.toISOString()],
    ['Invoices uploaded', invoices.length],
    ['Extracted', invoices.length - failed.length],
    ['Extraction failed', failed.length],
    ['Need review', invoices.filter(needsReview).length],
  ];
  if (reconciliation.available) {
    rows.push(
      ['Bank statement', reconciliation.statement?.fileName ?? ''],
      ['Already matched (confirmed)', confirmed],
      ['Exact matches (proposed)', count(MatchClass.EXACT_MATCH)],
      ['Probable matches (proposed)', count(MatchClass.PROBABLE_MATCH)],
      [
        'Amount differs or partial',
        count(MatchClass.AMOUNT_MISMATCH) + count(MatchClass.PARTIAL_MATCH),
      ],
      ['Invoices with no match', count(MatchClass.UNMATCHED)],
      [
        'Bank debits not matched to an invoice',
        reconciliation.unassignedDebitCount,
      ],
      [
        'Note',
        'Matches marked as proposals are not confirmed and changed nothing; confirm them in the Reconciliation screen.',
      ],
    );
  } else {
    rows.push(['Reconciliation', reconciliation.message ?? '']);
  }

  const sheet = workbook.addWorksheet('Summary');
  sheet.columns = [{ width: 38 }, { width: 70 }];
  sheet.addRow(['InvoiceOps AI Assistant: extracted invoice details']).font = {
    bold: true,
    size: 14,
  };
  sheet.addRow([]);
  for (const [label, value] of rows) {
    const row = sheet.addRow([label, cell(value)]);
    row.getCell(1).font = { bold: true };
  }

  const totals = totalsOf(
    [col('totalAmount', 'Total', 'money')],
    invoices.flatMap((i) =>
      i.totalAmount
        ? [{ currency: i.currency, totalAmount: i.totalAmount }]
        : [],
    ),
  );
  if (totals.length) {
    sheet.addRow([]);
    sheet.addRow(['Invoice totals by currency']).font = { bold: true };
    for (const total of totals) {
      sheet.addRow([
        cell(total.currency) ?? 'No currency',
        total.values.totalAmount,
      ]);
    }
  }
}

export async function buildAssistantWorkbook(
  results: AssistantResults,
  generatedAt: Date,
): Promise<Buffer> {
  const { invoices } = results;
  const workbook = new ExcelJS.Workbook();
  addSummary(workbook, results, generatedAt);

  addTable(
    workbook,
    'Invoices',
    INVOICE_COLUMNS,
    invoices.map((invoice) => ({
      file: invoice.fileName,
      status: invoice.displayStatus,
      invoiceNumber: invoice.invoiceNumber,
      vendor: invoice.vendorName,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.dueDate,
      currency: invoice.currency,
      subtotal: invoice.subtotal,
      taxTotal: invoice.taxTotal,
      totalAmount: invoice.totalAmount,
      validation: invoice.validationStatus,
      issues: invoice.issues.length,
      needsReview: yesNo(needsReview(invoice)),
      error: invoice.error,
    })),
  );

  addTable(
    workbook,
    'All fields',
    FIELD_COLUMNS,
    invoices.flatMap((invoice) =>
      invoice.fields.map((field) => ({
        ...identity(invoice),
        fieldKey: field.fieldKey,
        value: field.value,
        rawText: field.rawText,
        confidence: field.confidence,
        reviewRequired: yesNo(field.reviewRequired),
        source: field.source,
        page: field.page,
      })),
    ),
  );

  addTable(
    workbook,
    'Line items',
    LINE_COLUMNS,
    invoices.flatMap((invoice) =>
      invoice.lines.map((line) => ({
        ...identity(invoice),
        ...line,
        reviewRequired: yesNo(line.reviewRequired),
      })),
    ),
  );

  addTable(
    workbook,
    'Validation issues',
    ISSUE_COLUMNS,
    invoices.flatMap((invoice) =>
      invoice.issues.map((issue) => ({
        ...identity(invoice),
        severity: issue.severity,
        code: issue.code,
        message: issue.message,
        fieldKey: issue.fieldKey ?? null,
        expected: issue.expected ?? null,
        actual: issue.actual ?? null,
      })),
    ),
  );

  addReconciliation(workbook, results);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function proposalLabel({ proposal }: AssistantInvoice): string {
  if (!proposal) return 'Not compared (extraction failed)';
  return proposal.confirmed
    ? 'Already matched'
    : MATCH_LABEL[proposal.matchClass];
}

/** A combined debit settles several invoices, so all of them are named. */
function invoicesOf(
  debitId: string,
  invoices: AssistantInvoice[],
): string | null {
  const names = invoices
    .filter((invoice) => invoice.proposal?.bankTransactionId === debitId)
    .map((invoice) => invoice.invoiceNumber ?? invoice.fileName);
  return names.join(', ') || null;
}

function addReconciliation(
  workbook: ExcelJS.Workbook,
  { invoices, reconciliation }: AssistantResults,
): void {
  if (!reconciliation.available) {
    const sheet = workbook.addWorksheet('Reconciliation');
    sheet.columns = [{ width: 110 }];
    sheet.addRow([reconciliation.message ?? '']).font = { bold: true };
    return;
  }
  const debits = new Map(reconciliation.debits.map((d) => [d.id, d]));
  addTable(
    workbook,
    'Reconciliation',
    RECON_COLUMNS,
    invoices.map((invoice) => {
      const debit = invoice.proposal?.bankTransactionId
        ? debits.get(invoice.proposal.bankTransactionId)
        : undefined;
      return {
        file: invoice.fileName,
        invoiceNumber: invoice.invoiceNumber,
        vendor: invoice.vendorName,
        currency: invoice.currency,
        totalAmount: invoice.totalAmount,
        proposal: proposalLabel(invoice),
        bankDate: debit?.date ?? null,
        bankDescription: debit?.description ?? null,
        bankAmount: debit?.amount ?? null,
        score: invoice.proposal?.score ?? null,
        note: invoice.proposal?.note ?? invoice.error,
      };
    }),
  );
  addTable(
    workbook,
    'Bank debits',
    DEBIT_COLUMNS,
    reconciliation.debits.map((debit) => ({
      date: debit.date,
      description: debit.description,
      reference: debit.reference,
      amount: debit.amount,
      currency: debit.currency,
      state: debit.reconState,
      proposedInvoice: invoicesOf(debit.id, invoices),
    })),
  );
}
