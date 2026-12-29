// `npm run gen:demo-assets`: fictional invoice PDFs, their demo-adapter fixtures
// and the bank statement CSV. Output is byte-for-byte reproducible (the AI
// service recognises demo documents by sha256).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_CSV_ROWS } from '../database/seed/banking';
import { InvoiceSpec, VENDORS } from '../database/seed/dataset';
import { fixture, FixtureOptions } from './demo-assets/fixture';
import { layoutInvoice, LayoutOptions, PageLayout } from './demo-assets/layout';
import { pdf, PdfOptions } from './demo-assets/pdf';

const root = join(__dirname, '..', 'demo');
const fixtureDir = join(
  __dirname,
  '..',
  'services',
  'ai-document-service',
  'app',
  'extractors',
  'demo_fixtures',
);

// None of these numbers is seeded, so the first upload is never a duplicate.
const clean: InvoiceSpec = {
  number: 'SUM-2026-00432',
  vendor: 'summit',
  date: '2026-12-09',
  termsDays: 30,
  tax: 'SALES',
  state: 'EXTRACTED',
  lines: [
    ['Laptop docking stations', '5', '129.00'],
    ['Wireless keyboards', '10', '39.50'],
  ],
};
const wrongTotal: InvoiceSpec = {
  number: 'CL-7902',
  vendor: 'cedar',
  date: '2026-12-08',
  termsDays: 15,
  tax: 'SALES',
  state: 'EXTRACTED',
  lines: [['Express courier batch', '8', '62.50']],
  totalError: '50.00',
};
const gst: InvoiceSpec = {
  number: 'STS/26-27/152',
  vendor: 'saffron',
  date: '2026-12-10',
  termsDays: 45,
  tax: 'GST_INTRA',
  state: 'EXTRACTED',
  lines: [['Data migration services', '12', '4200.00']],
};
const twoPages: InvoiceSpec = {
  number: 'HCS-10190',
  vendor: 'harbor',
  date: '2026-12-11',
  termsDays: 30,
  tax: 'NONE',
  state: 'EXTRACTED',
  lines: [
    ['Cloud hosting, November', '1', '1200.00'],
    ['Backup storage, TB', '4', '22.50'],
    ['Priority support', '1', '300.00'],
    ['Domain renewals', '6', '14.00'],
  ],
};
const missingFields: InvoiceSpec = {
  number: 'NFC-2261',
  vendor: 'northwind',
  date: '2026-12-12',
  termsDays: 30,
  tax: 'NONE',
  state: 'EXTRACTED',
  lines: [['Window cleaning, both floors', '1', '385.00']],
};
const fadedScan: InvoiceSpec = {
  number: 'IPW-0617',
  vendor: 'indigo',
  date: '2026-12-13',
  termsDays: 30,
  tax: 'GST_INTER',
  state: 'EXTRACTED',
  lines: [['Event banners', '40', '350.00']],
};

interface DemoInvoice {
  spec: InvoiceSpec;
  layout?: LayoutOptions;
  pdf?: PdfOptions;
  confidence?: FixtureOptions['confidence'];
}

const invoices: Record<string, DemoInvoice> = {
  'SUM-2026-00432': { spec: clean },
  // Same invoice scanned again: different bytes, same vendor, number and total.
  'SUM-2026-00432-rescan': {
    spec: clean,
    layout: { footer: 'Re-scanned copy' },
  },
  'CL-7902-wrong-total': { spec: wrongTotal },
  'STS-26-27-152-gst': { spec: gst },
  'HCS-10190-two-pages': { spec: twoPages, layout: { firstPageLines: 2 } },
  'NFC-2261-missing-fields': {
    spec: missingFields,
    layout: { omitDueTerms: true },
  },
  'IPW-0617-faded-scan': {
    spec: fadedScan,
    layout: { footer: 'Scanned-style copy' },
    pdf: { gray: 0.45 },
    confidence: { INVOICE_RECEIPT_ID: 61.4, TOTAL: 54.2, VENDOR_NAME: 72.8 },
  },
};

const csv = [
  'Date,Description,Reference,Debit,Credit,Currency',
  ...DEMO_CSV_ROWS.map((row) => {
    const outgoing = row.signedAmount.startsWith('-');
    const amount = row.signedAmount.replace('-', '');
    return [
      row.date,
      row.description,
      row.reference,
      outgoing ? amount : '',
      outgoing ? '' : amount,
      row.currency,
    ].join(',');
  }),
  '',
].join('\n');

/**
 * Ground truth for the live accuracy run (`npm run live:accuracy`): the text
 * printed on each PDF, taken from the layout and never from an extraction.
 * Only fields that are printed appear, so a document without a due date has no
 * `invoice.dueDate` label.
 */
function labelsFor(pages: PageLayout[]): Record<string, string | number> {
  const labels: Record<string, string | number> = {};
  const byType: Record<string, string> = {
    VENDOR_NAME: 'vendor.name',
    INVOICE_RECEIPT_ID: 'invoice.number',
    INVOICE_RECEIPT_DATE: 'invoice.date',
    DUE_DATE: 'invoice.dueDate',
    RECEIVER_NAME: 'customer.name',
    SUBTOTAL: 'amount.subtotal',
    TOTAL: 'amount.total',
  };
  for (const mark of pages.flatMap((page) => page.summary)) {
    if (mark.type === 'OTHER') {
      if (mark.label?.[3] === 'GSTIN:') labels['vendor.gstin'] = mark.value[3];
      if (mark.label?.[3] === 'Currency:') {
        labels['invoice.currency'] = mark.value[3];
      }
    } else if (byType[mark.type]) {
      labels[byType[mark.type]] = mark.value[3];
    }
  }
  labels.lineItemCount = pages.reduce((sum, page) => sum + page.rows.length, 0);
  return labels;
}

const labelSet: Record<string, Record<string, string | number>> = {};
for (const dir of [join(root, 'invoices'), join(root, 'bank'), fixtureDir]) {
  mkdirSync(dir, { recursive: true });
}
for (const [name, demo] of Object.entries(invoices)) {
  const pages = layoutInvoice(demo.spec, demo.layout);
  const bytes = pdf(
    pages.map((page) => page.texts),
    demo.pdf,
  );
  const data = fixture(name, bytes, pages, {
    currency: VENDORS[demo.spec.vendor].currency,
    confidence: demo.confidence,
  });
  labelSet[`${name}.pdf`] = labelsFor(pages);
  writeFileSync(join(root, 'invoices', `${name}.pdf`), bytes);
  writeFileSync(
    join(fixtureDir, `${name}.json`),
    `${JSON.stringify(data, null, 2)}\n`,
  );
}
writeFileSync(
  join(root, 'invoices', 'labels.json'),
  `${JSON.stringify(labelSet, null, 2)}\n`,
);
writeFileSync(join(root, 'bank', 'demo-bank-statement.csv'), csv);
process.stdout.write(
  `Wrote ${Object.keys(invoices).length} invoice PDFs with fixtures and demo-bank-statement.csv\n`,
);
