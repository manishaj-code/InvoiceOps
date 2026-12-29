// The fictional demo dataset (contracts §12). Pure data: no database access.
// Every name, address, tax number and reference here is invented.

export const DEMO_ORG = {
  key: 'org',
  name: 'Demo Org (InvoiceOps)',
  baseCurrency: 'USD',
} as const;

export const DEMO_USERS = [
  { role: 'ADMIN', email: 'admin@demo.invoiceops.test', name: 'Demo Admin' },
  {
    role: 'ACCOUNTANT',
    email: 'accountant@demo.invoiceops.test',
    name: 'Demo Accountant',
  },
  {
    role: 'APPROVER',
    email: 'approver@demo.invoiceops.test',
    name: 'Demo Approver',
  },
] as const;

export interface VendorSpec {
  name: string;
  currency: 'USD' | 'INR';
  address: string;
  email: string;
  gstin?: string;
}

export const VENDORS = {
  summit: {
    name: 'Summit Office Supplies LLC',
    currency: 'USD',
    address: '14 Fictional Ridge Road, Demoville, CO 80000',
    email: 'billing@summit-office.invalid',
  },
  harbor: {
    name: 'Harbor Cloud Services Inc',
    currency: 'USD',
    address: '200 Sample Quay, Testport, WA 98000',
    email: 'accounts@harbor-cloud.invalid',
  },
  cedar: {
    name: 'Cedar Logistics Co',
    currency: 'USD',
    address: '8 Placeholder Depot Lane, Mockford, OH 43000',
    email: 'ar@cedar-logistics.invalid',
  },
  northwind: {
    name: 'Northwind Facility Care Ltd',
    currency: 'USD',
    address: '31 Example Court, Faketown, NJ 07000',
    email: 'finance@northwind-care.invalid',
  },
  saffron: {
    name: 'Saffron Tech Solutions Pvt Ltd',
    currency: 'INR',
    address: '5th Floor, Demo Tech Park, Bengaluru 560000',
    email: 'accounts@saffron-tech.invalid',
    gstin: '29AAAAA0000A1ZY',
  },
  indigo: {
    name: 'Indigo Print Works Pvt Ltd',
    currency: 'INR',
    address: '12 Sample Industrial Estate, Pune 411000',
    email: 'billing@indigo-print.invalid',
    gstin: '27BBBBB1111B1ZN',
  },
} satisfies Record<string, VendorSpec>;

export type VendorKey = keyof typeof VENDORS;

export const CUSTOMERS = {
  head: {
    name: 'Demo Org (InvoiceOps)',
    address: '1 Illustration Avenue, Demoville, CO 80000',
  },
  india: {
    name: 'Demo Org India Unit',
    address: '2 Illustration Road, Bengaluru 560000',
  },
} as const;

export type TaxScheme = 'NONE' | 'SALES' | 'GST_INTRA' | 'GST_INTER';

export const TAX_COMPONENTS: Record<
  TaxScheme,
  readonly { kind: 'CGST' | 'SGST' | 'IGST' | 'OTHER'; rate: string }[]
> = {
  NONE: [],
  SALES: [{ kind: 'OTHER', rate: '8.25' }],
  GST_INTRA: [
    { kind: 'CGST', rate: '9' },
    { kind: 'SGST', rate: '9' },
  ],
  GST_INTER: [{ kind: 'IGST', rate: '18' }],
};

export type SeedState =
  'APPROVED' | 'EXTRACTED' | 'NEEDS_REVIEW' | 'SUBMITTED' | 'REJECTED';

export interface InvoiceSpec {
  number: string;
  vendor: VendorKey;
  date: string;
  termsDays: number;
  tax: TaxScheme;
  state: SeedState;
  /** [description, quantity, unit price] */
  lines: readonly (readonly [string, string, string])[];
  /** Added to the printed total so validation has a real error to find. */
  totalError?: string;
}

export const INVOICES: readonly InvoiceSpec[] = [
  // Approved and fully paid
  {
    number: 'SUM-2026-00391',
    vendor: 'summit',
    date: '2026-10-02',
    termsDays: 30,
    tax: 'SALES',
    state: 'APPROVED',
    lines: [
      ['Printer paper, case', '20', '42.50'],
      ['Toner cartridge', '4', '89.99'],
    ],
  },
  {
    number: 'HCS-10045',
    vendor: 'harbor',
    date: '2026-10-05',
    termsDays: 30,
    tax: 'NONE',
    state: 'APPROVED',
    lines: [
      ['Cloud hosting, September', '1', '1200.00'],
      ['Priority support', '1', '300.00'],
    ],
  },
  {
    number: 'STS/26-27/118',
    vendor: 'saffron',
    date: '2026-10-12',
    termsDays: 45,
    tax: 'GST_INTRA',
    state: 'APPROVED',
    lines: [['Consulting hours', '40', '2500.00']],
  },
  {
    number: 'CL-7781',
    vendor: 'cedar',
    date: '2026-10-20',
    termsDays: 15,
    tax: 'NONE',
    state: 'APPROVED',
    lines: [['Regional freight run', '3', '415.00']],
  },
  {
    number: 'IPW-0552',
    vendor: 'indigo',
    date: '2026-11-03',
    termsDays: 30,
    tax: 'GST_INTER',
    state: 'APPROVED',
    lines: [['Product brochures', '500', '18.00']],
  },
  // Approved and partially paid
  {
    number: 'NFC-2201',
    vendor: 'northwind',
    date: '2026-11-01',
    termsDays: 30,
    tax: 'NONE',
    state: 'APPROVED',
    lines: [['Office cleaning contract, October', '1', '2400.00']],
  },
  {
    number: 'HCS-10078',
    vendor: 'harbor',
    date: '2026-11-05',
    termsDays: 30,
    tax: 'NONE',
    state: 'APPROVED',
    lines: [['Workspace licences', '25', '48.00']],
  },
  {
    number: 'STS/26-27/131',
    vendor: 'saffron',
    date: '2026-11-08',
    termsDays: 45,
    tax: 'GST_INTRA',
    state: 'APPROVED',
    lines: [['Integration development', '30', '3000.00']],
  },
  // Approved and unpaid
  {
    number: 'SUM-2026-00418',
    vendor: 'summit',
    date: '2026-11-18',
    termsDays: 30,
    tax: 'SALES',
    state: 'APPROVED',
    lines: [['Ergonomic chairs', '6', '189.00']],
  },
  {
    number: 'CL-7810',
    vendor: 'cedar',
    date: '2026-11-01',
    termsDays: 15,
    tax: 'NONE',
    state: 'APPROVED',
    lines: [['Warehouse handling', '1', '980.00']],
  },
  {
    number: 'IPW-0590',
    vendor: 'indigo',
    date: '2026-11-28',
    termsDays: 30,
    tax: 'GST_INTER',
    state: 'APPROVED',
    lines: [['Event banners', '12', '1450.00']],
  },
  // Waiting for review or approval
  {
    number: 'HCS-10102',
    vendor: 'harbor',
    date: '2026-12-02',
    termsDays: 30,
    tax: 'NONE',
    state: 'EXTRACTED',
    lines: [['Cloud hosting, November', '1', '1260.00']],
  },
  {
    number: 'STS/26-27/145',
    vendor: 'saffron',
    date: '2026-12-03',
    termsDays: 45,
    tax: 'GST_INTRA',
    state: 'EXTRACTED',
    lines: [['Support retainer', '1', '50000.00']],
  },
  {
    // Potential duplicate of STS/26-27/145: same total, near date and number.
    number: 'STS/26-27/146',
    vendor: 'saffron',
    date: '2026-12-05',
    termsDays: 45,
    tax: 'GST_INTRA',
    state: 'NEEDS_REVIEW',
    lines: [['Support retainer', '1', '50000.00']],
  },
  {
    number: 'NFC-2240',
    vendor: 'northwind',
    date: '2026-12-01',
    termsDays: 30,
    tax: 'SALES',
    state: 'NEEDS_REVIEW',
    lines: [['Carpet deep clean', '2', '640.00']],
    totalError: '100.00',
  },
  {
    // Exact duplicate of the approved SUM-2026-00418.
    number: 'SUM-2026-00418',
    vendor: 'summit',
    date: '2026-11-18',
    termsDays: 30,
    tax: 'SALES',
    state: 'NEEDS_REVIEW',
    lines: [['Ergonomic chairs', '6', '189.00']],
  },
  {
    number: 'SUM-2026-00425',
    vendor: 'summit',
    date: '2026-12-04',
    termsDays: 30,
    tax: 'SALES',
    state: 'SUBMITTED',
    lines: [['Standing desks', '3', '415.00']],
  },
  {
    number: 'IPW-0601',
    vendor: 'indigo',
    date: '2026-12-06',
    termsDays: 30,
    tax: 'GST_INTER',
    state: 'REJECTED',
    lines: [['Calendars, wrong design', '200', '95.00']],
  },
];

/** Records that never reached extraction, so they carry no business data. */
export const UNPROCESSED = [
  { key: 'uploaded', processingStatus: 'UPLOADED', createdOn: '2026-12-14' },
  { key: 'failed', processingStatus: 'FAILED', createdOn: '2026-12-15' },
] as const;

/** Pairs as [newer invoice index, older invoice index] into INVOICES. */
export const DUPLICATE_PAIRS = [
  {
    subject: 15,
    matched: 8,
    kind: 'EXACT_INVOICE',
    score: '1.0000',
    detail: 'Same vendor, invoice number, date and total',
  },
  {
    subject: 13,
    matched: 12,
    kind: 'POTENTIAL',
    score: '0.8000',
    detail: 'Same vendor and total, similar number, dates 2 days apart',
  },
] as const;
