// Demo invoices with fields, line items, taxes, approvals and duplicate pairs.
// These are database-only records: no document, no extraction, no confidence.
import { FieldSource, Prisma, PrismaClient } from '@prisma/client';
import { normalizeInvoiceNumber } from '../../apps/backend/src/common/normalize/identifiers';
import { computePaymentStatus } from '../../apps/backend/src/payments/payment-status';
import { Money } from '../../apps/backend/src/common/money/money';
import { PAYMENTS } from './banking';
import {
  CUSTOMERS,
  DUPLICATE_PAIRS,
  INVOICES,
  InvoiceSpec,
  SeedState,
  UNPROCESSED,
  VENDORS,
  VendorSpec,
} from './dataset';
import { addDays, day, DEMO_ORG_ID, invoiceTotals, seedId } from './support';

const STATUSES: Record<
  SeedState,
  Pick<
    Prisma.InvoiceCreateManyInput,
    'processingStatus' | 'reviewStatus' | 'approvalStatus'
  >
> = {
  APPROVED: {
    processingStatus: 'SUCCEEDED',
    reviewStatus: 'REVIEWED',
    approvalStatus: 'APPROVED',
  },
  REJECTED: {
    processingStatus: 'SUCCEEDED',
    reviewStatus: 'REVIEWED',
    approvalStatus: 'REJECTED',
  },
  SUBMITTED: {
    processingStatus: 'SUCCEEDED',
    reviewStatus: 'REVIEWED',
    approvalStatus: 'PENDING',
  },
  NEEDS_REVIEW: {
    processingStatus: 'SUCCEEDED',
    reviewStatus: 'NEEDS_REVIEW',
    approvalStatus: 'PENDING',
  },
  EXTRACTED: {
    processingStatus: 'SUCCEEDED',
    reviewStatus: 'NOT_REVIEWED',
    approvalStatus: 'PENDING',
  },
};

export const invoiceId = (index: number) => seedId(`invoice:${index}`);

const customerKey = (spec: InvoiceSpec) =>
  VENDORS[spec.vendor].currency === 'INR' ? 'india' : 'head';

function header(
  spec: InvoiceSpec,
  index: number,
): Prisma.InvoiceCreateManyInput {
  const vendor = VENDORS[spec.vendor];
  const totals = invoiceTotals(spec);
  const allocated = PAYMENTS.filter(
    (payment) =>
      payment.invoiceNumber === spec.number && spec.state === 'APPROVED',
  ).reduce(
    (sum, payment) => sum.add(Money.parse(payment.amount)),
    Money.zero(),
  );
  const createdAt = day(addDays(spec.date, 1));

  return {
    id: invoiceId(index),
    organizationId: DEMO_ORG_ID,
    vendorId: seedId(`vendor:${spec.vendor}`),
    customerId: seedId(`customer:${customerKey(spec)}`),
    invoiceNumber: spec.number,
    invoiceNumberNorm: normalizeInvoiceNumber(spec.number),
    invoiceDate: day(spec.date),
    dueDate: day(addDays(spec.date, spec.termsDays)),
    currency: vendor.currency,
    paymentTerms: `Net ${spec.termsDays}`,
    subtotal: totals.subtotal.toString(),
    taxableAmount: totals.subtotal.toString(),
    taxTotal: totals.taxTotal?.toString() ?? null,
    totalAmount: totals.total.toString(),
    allocatedAmount: allocated.toString(),
    paymentStatus: computePaymentStatus(totals.total, allocated).status,
    ...STATUSES[spec.state],
    submittedById: ['APPROVED', 'REJECTED', 'SUBMITTED'].includes(spec.state)
      ? seedId('user:ACCOUNTANT')
      : null,
    isDemo: true,
    createdAt,
  };
}

function fields(
  spec: InvoiceSpec,
  index: number,
): Prisma.InvoiceFieldCreateManyInput[] {
  const vendor: VendorSpec = VENDORS[spec.vendor];
  const totals = invoiceTotals(spec);
  const values: [group: string, fieldKey: string, value: string | undefined][] =
    [
      ['Invoice', 'invoice.number', spec.number],
      ['Invoice', 'invoice.date', spec.date],
      ['Invoice', 'invoice.dueDate', addDays(spec.date, spec.termsDays)],
      ['Invoice', 'invoice.currency', vendor.currency],
      ['Invoice', 'invoice.paymentTerms', `Net ${spec.termsDays}`],
      ['Vendor', 'vendor.name', vendor.name],
      ['Vendor', 'vendor.address', vendor.address],
      ['Vendor', 'vendor.gstin', vendor.gstin],
      ['Bill To', 'customer.name', CUSTOMERS[customerKey(spec)].name],
      ['Financial', 'amount.subtotal', totals.subtotal.toString()],
      ['Financial', 'amount.taxable', totals.subtotal.toString()],
      ['Financial', 'amount.taxTotal', totals.taxTotal?.toString()],
      ['Financial', 'amount.total', totals.total.toString()],
      ...totals.taxes.flatMap((tax): [string, string, string][] => {
        const key = `tax.${tax.kind.toLowerCase()}`;
        return [
          ['Tax', key, tax.amount.toString()],
          ['Tax', `${key}.rate`, tax.rate],
        ];
      }),
    ];

  return values
    .filter(
      (entry): entry is [string, string, string] => entry[2] !== undefined,
    )
    .map(([group, fieldKey, value]) => ({
      id: seedId(`field:${index}:${fieldKey}`),
      organizationId: DEMO_ORG_ID,
      invoiceId: invoiceId(index),
      group,
      fieldKey,
      currentValue: value,
      source: FieldSource.MANUAL,
    }));
}

function approvals(
  spec: InvoiceSpec,
  index: number,
): Prisma.ApprovalCreateManyInput[] {
  if (!['APPROVED', 'REJECTED', 'SUBMITTED'].includes(spec.state)) return [];
  const row = (
    action: 'SUBMITTED' | 'APPROVED' | 'REJECTED',
    role: 'ACCOUNTANT' | 'APPROVER',
    offset: number,
    comment: string | null = null,
  ) => ({
    id: seedId(`approval:${index}:${action}`),
    organizationId: DEMO_ORG_ID,
    invoiceId: invoiceId(index),
    action,
    userId: seedId(`user:${role}`),
    comment,
    createdAt: day(addDays(spec.date, offset)),
  });

  const submitted = row('SUBMITTED', 'ACCOUNTANT', 2);
  if (spec.state === 'SUBMITTED') return [submitted];
  return [
    submitted,
    spec.state === 'APPROVED'
      ? row('APPROVED', 'APPROVER', 3)
      : row(
          'REJECTED',
          'APPROVER',
          3,
          'Demo: printed design does not match order',
        ),
  ];
}

export async function seedInvoices(prisma: PrismaClient): Promise<void> {
  const processed = INVOICES.map(header);
  const unprocessed = UNPROCESSED.map(
    ({ key, processingStatus, createdOn }) => ({
      id: seedId(`invoice:${key}`),
      organizationId: DEMO_ORG_ID,
      processingStatus,
      isDemo: true,
      createdAt: day(createdOn),
    }),
  );
  await prisma.invoice.createMany({
    data: [...processed, ...unprocessed],
    skipDuplicates: true,
  });
  await prisma.invoiceField.createMany({
    data: INVOICES.flatMap(fields),
    skipDuplicates: true,
  });
  await prisma.invoiceLineItem.createMany({
    data: INVOICES.flatMap((spec, index) =>
      invoiceTotals(spec).lines.map((line) => ({
        id: seedId(`line:${index}:${line.lineNo}`),
        organizationId: DEMO_ORG_ID,
        invoiceId: invoiceId(index),
        ...line,
        lineTotal: line.lineTotal.toString(),
        source: FieldSource.MANUAL,
      })),
    ),
    skipDuplicates: true,
  });
  await prisma.invoiceTax.createMany({
    data: INVOICES.flatMap((spec, index) =>
      invoiceTotals(spec).taxes.map((tax) => ({
        id: seedId(`tax:${index}:${tax.kind}`),
        organizationId: DEMO_ORG_ID,
        invoiceId: invoiceId(index),
        kind: tax.kind,
        rate: tax.rate,
        amount: tax.amount.toString(),
      })),
    ),
    skipDuplicates: true,
  });
  await prisma.approval.createMany({
    data: INVOICES.flatMap(approvals),
    skipDuplicates: true,
  });
  await prisma.duplicateDetection.createMany({
    data: DUPLICATE_PAIRS.map(({ subject, matched, kind, score, detail }) => ({
      id: seedId(`duplicate:${subject}:${matched}`),
      organizationId: DEMO_ORG_ID,
      invoiceId: invoiceId(subject),
      matchedInvoiceId: invoiceId(matched),
      kind,
      score,
      reasons: [{ signal: 'demo_seed', detail, weight: Number(score) }],
    })),
    skipDuplicates: true,
  });
}
