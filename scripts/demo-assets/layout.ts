// Lays out a demo invoice and records, for every value printed, what it is and
// where it is. The PDF and its extraction fixture come from the same layout.
import {
  CUSTOMERS,
  InvoiceSpec,
  VENDORS,
  VendorSpec,
} from '../../database/seed/dataset';
import { addDays, invoiceTotals } from '../../database/seed/support';
import { PdfText, textWidth } from './pdf';

export interface SummaryMark {
  /** Textract summary field type. */
  type: string;
  label?: PdfText;
  value: PdfText;
  money?: boolean;
}

export interface CellMark {
  type: 'ITEM' | 'QUANTITY' | 'UNIT_PRICE' | 'PRICE';
  value: PdfText;
}

export interface PageLayout {
  texts: PdfText[];
  summary: SummaryMark[];
  rows: CellMark[][];
}

export interface LayoutOptions {
  footer?: string;
  /** Omit the due date and payment terms, as some real invoices do. */
  omitDueTerms?: boolean;
  /** Line items on the first page; the rest and the totals go to page two. */
  firstPageLines?: number;
}

const emptyPage = (): PageLayout => ({ texts: [], summary: [], rows: [] });

/** Prints a value, optionally after an inline "Label:" prefix, and marks it. */
function field(
  page: PageLayout,
  type: string,
  [x, y, size, value]: PdfText,
  prefix?: string,
): void {
  if (!prefix) {
    page.texts.push([x, y, size, value]);
    page.summary.push({ type, value: [x, y, size, value] });
    return;
  }
  page.texts.push([x, y, size, `${prefix} ${value}`]);
  page.summary.push({
    type,
    label: [x, y, size, prefix],
    value: [x + textWidth(`${prefix} `, size), y, size, value],
  });
}

export function layoutInvoice(
  spec: InvoiceSpec,
  options: LayoutOptions = {},
): PageLayout[] {
  const vendor: VendorSpec = VENDORS[spec.vendor];
  const totals = invoiceTotals(spec);
  const billTo = CUSTOMERS[vendor.currency === 'INR' ? 'india' : 'head'];
  const first = emptyPage();

  first.texts.push([
    50,
    800,
    9,
    'DEMO DOCUMENT - fictional data, not a real invoice',
  ]);
  field(first, 'VENDOR_NAME', [50, 770, 18, vendor.name]);
  field(first, 'VENDOR_ADDRESS', [50, 752, 10, vendor.address]);
  first.texts.push([50, 738, 10, vendor.email]);
  if (vendor.gstin)
    field(first, 'OTHER', [50, 724, 10, vendor.gstin], 'GSTIN:');
  first.texts.push([400, 770, 20, 'INVOICE']);
  field(
    first,
    'INVOICE_RECEIPT_ID',
    [400, 748, 10, spec.number],
    'Invoice No:',
  );
  field(
    first,
    'INVOICE_RECEIPT_DATE',
    [400, 734, 10, spec.date],
    'Invoice Date:',
  );
  if (!options.omitDueTerms) {
    field(
      first,
      'DUE_DATE',
      [400, 720, 10, addDays(spec.date, spec.termsDays)],
      'Due Date:',
    );
    field(
      first,
      'PAYMENT_TERMS',
      [400, 706, 10, `Net ${spec.termsDays}`],
      'Payment Terms:',
    );
  }
  field(first, 'OTHER', [400, 692, 10, vendor.currency], 'Currency:');
  first.texts.push([50, 670, 11, 'Bill To:']);
  field(first, 'RECEIVER_NAME', [50, 655, 10, billTo.name]);
  field(first, 'RECEIVER_ADDRESS', [50, 641, 10, billTo.address]);
  tableHeader(first, 600);

  const pages = [first];
  let page = first;
  let y = 580;
  totals.lines.forEach((line, index) => {
    if (index === options.firstPageLines) {
      page = emptyPage();
      pages.push(page);
      tableHeader(page, 790);
      y = 770;
    }
    const cells: CellMark[] = [
      { type: 'ITEM', value: [50, y, 10, line.description] },
      { type: 'QUANTITY', value: [320, y, 10, line.quantity] },
      { type: 'UNIT_PRICE', value: [390, y, 10, line.unitPrice] },
      { type: 'PRICE', value: [490, y, 10, line.lineTotal.toString()] },
    ];
    page.rows.push(cells);
    page.texts.push(...cells.map((cell) => cell.value));
    y -= 18;
  });
  y -= 14;

  const summary: [string, string, string][] = [
    ['SUBTOTAL', 'Subtotal', totals.subtotal.toString()],
    ...totals.taxes.map((tax): [string, string, string] => [
      'TAX',
      `${tax.kind === 'OTHER' ? 'Sales Tax' : tax.kind} ${tax.rate}%`,
      tax.amount.toString(),
    ]),
    ['TOTAL', `Total ${vendor.currency}`, totals.total.toString()],
  ];
  for (const [type, label, value] of summary) {
    page.texts.push([390, y, 11, label], [490, y, 11, value]);
    page.summary.push({
      type,
      label: [390, y, 11, label],
      value: [490, y, 11, value],
      money: true,
    });
    y -= 18;
  }
  if (options.footer) pages[0].texts.push([50, 80, 9, options.footer]);
  return pages;
}

function tableHeader(page: PageLayout, y: number): void {
  page.texts.push(
    [50, y, 10, 'Description'],
    [320, y, 10, 'Qty'],
    [390, y, 10, 'Unit Price'],
    [490, y, 10, 'Amount'],
  );
}
