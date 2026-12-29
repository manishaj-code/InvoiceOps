// Demo payments and bank rows. The seeded statement covers P1–P4; the CSV used in
// the live demo covers P5–P8, so uploading it is never a duplicate of seed data.
import type { VendorKey } from './dataset';

export interface PaymentSpec {
  vendor: VendorKey;
  date: string;
  amount: string;
  reference: string;
  /** Invoice number to allocate the whole payment to; null = unallocated. */
  invoiceNumber: string | null;
}

export const PAYMENTS: readonly PaymentSpec[] = [
  {
    vendor: 'summit',
    date: '2026-10-28',
    amount: '1309.78',
    reference: 'ACH-DEMO-1001',
    invoiceNumber: 'SUM-2026-00391',
  },
  {
    vendor: 'harbor',
    date: '2026-10-30',
    amount: '1500.00',
    reference: 'ACH-DEMO-1002',
    invoiceNumber: 'HCS-10045',
  },
  {
    vendor: 'saffron',
    date: '2026-11-10',
    amount: '118000.00',
    reference: 'NEFT-DEMO-1003',
    invoiceNumber: 'STS/26-27/118',
  },
  {
    vendor: 'cedar',
    date: '2026-11-02',
    amount: '1245.00',
    reference: 'ACH-DEMO-1004',
    invoiceNumber: 'CL-7781',
  },
  {
    vendor: 'indigo',
    date: '2026-11-25',
    amount: '10620.00',
    reference: 'NEFT-DEMO-1005',
    invoiceNumber: 'IPW-0552',
  },
  {
    vendor: 'northwind',
    date: '2026-11-20',
    amount: '1000.00',
    reference: 'ACH-DEMO-1006',
    invoiceNumber: 'NFC-2201',
  },
  {
    vendor: 'harbor',
    date: '2026-11-27',
    amount: '600.00',
    reference: 'ACH-DEMO-1007',
    invoiceNumber: 'HCS-10078',
  },
  {
    vendor: 'saffron',
    date: '2026-11-30',
    amount: '50000.00',
    reference: 'NEFT-DEMO-1008',
    invoiceNumber: 'STS/26-27/131',
  },
  {
    vendor: 'northwind',
    date: '2026-12-08',
    amount: '750.00',
    reference: 'ACH-DEMO-1009',
    invoiceNumber: null,
  },
];

export interface BankRowSpec {
  date: string;
  description: string;
  reference: string;
  /** Negative is money out. */
  signedAmount: string;
  currency: 'USD' | 'INR';
}

export const SEEDED_STATEMENT = {
  fileName: 'seed-statement-2026-11.csv',
  accountLabel: 'Demo operating account',
  rows: [
    // Exact: reference and amount
    {
      date: '2026-10-28',
      description: 'ACH SUMMIT OFFICE SUPPLIES',
      reference: 'ACH-DEMO-1001',
      signedAmount: '-1309.78',
      currency: 'USD',
    },
    // Probable: amount and vendor, no reference, two days later
    {
      date: '2026-11-01',
      description: 'ONLINE TRANSFER HARBOR CLOUD',
      reference: '',
      signedAmount: '-1500.00',
      currency: 'USD',
    },
    // Partial: reference found, smaller amount
    {
      date: '2026-11-10',
      description: 'NEFT SAFFRON TECH PART 1',
      reference: 'NEFT-DEMO-1003',
      signedAmount: '-60000.00',
      currency: 'INR',
    },
    // Mismatch: reference found, larger amount
    {
      date: '2026-11-02',
      description: 'ACH CEDAR LOGISTICS',
      reference: 'ACH-DEMO-1004',
      signedAmount: '-1254.00',
      currency: 'USD',
    },
    // Unmatched
    {
      date: '2026-11-15',
      description: 'MONTHLY ACCOUNT SERVICE FEE',
      reference: '',
      signedAmount: '-35.00',
      currency: 'USD',
    },
    // Credit: never suggested against vendor invoices
    {
      date: '2026-11-18',
      description: 'INCOMING REFUND CEDAR LOGISTICS',
      reference: 'RF-DEMO-22',
      signedAmount: '120.00',
      currency: 'USD',
    },
  ],
} satisfies {
  fileName: string;
  accountLabel: string;
  rows: BankRowSpec[];
};

export const DEMO_CSV_ROWS: readonly BankRowSpec[] = [
  {
    date: '2026-11-25',
    description: 'NEFT INDIGO PRINT WORKS',
    reference: 'NEFT-DEMO-1005',
    signedAmount: '-10620.00',
    currency: 'INR',
  },
  {
    date: '2026-11-22',
    description: 'TRANSFER NORTHWIND FACILITY CARE',
    reference: '',
    signedAmount: '-1000.00',
    currency: 'USD',
  },
  {
    date: '2026-11-27',
    description: 'ACH HARBOR CLOUD PART PAYMENT',
    reference: 'ACH-DEMO-1007',
    signedAmount: '-350.00',
    currency: 'USD',
  },
  {
    date: '2026-11-30',
    description: 'NEFT SAFFRON TECH',
    reference: 'NEFT-DEMO-1008',
    signedAmount: '-50500.00',
    currency: 'INR',
  },
  {
    date: '2026-12-10',
    description: 'CARD PURCHASE DEMO CAFE',
    reference: '',
    signedAmount: '-18.40',
    currency: 'USD',
  },
  {
    date: '2026-12-11',
    description: 'INCOMING TRANSFER CUSTOMER RECEIPT',
    reference: 'IN-DEMO-77',
    signedAmount: '2500.00',
    currency: 'USD',
  },
];
