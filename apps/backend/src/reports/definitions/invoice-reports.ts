// Reports built from invoices alone: listing, duplicates and tax.
import { DuplicateDecision, PaymentStatus, Prisma } from '@prisma/client';
import { Money } from '../../common/money/money';
import {
  DISPLAY_STATUSES,
  DisplayStatus,
  invoiceDisplayStatus,
} from '../../invoices/display-status';
import { ListInvoicesDto } from '../../invoices/dto/list-invoices.dto';
import { invoiceListWhere } from '../../invoices/invoice-list.filters';
import type {
  ReportDefinition,
  ReportFilters,
  ReportRow,
} from '../report.types';
import { amount, bounded, count, date, day, money, TAKE, text } from './shared';

/** The invoice list's own filter, so a report and the list agree. */
function invoiceWhere(filters: ReportFilters): Prisma.InvoiceWhereInput {
  return invoiceListWhere(
    Object.assign(new ListInvoicesDto(), {
      from: filters.from,
      to: filters.to,
      vendorId: filters.vendorId,
      displayStatus: filters.status as DisplayStatus | undefined,
      paymentStatus: filters.paymentStatus as PaymentStatus | undefined,
    }),
  );
}

const invoices: ReportDefinition = {
  type: 'invoices',
  title: 'Invoice summary',
  capability: 'report.view',
  dateLabel: 'Invoice date',
  filters: ['from', 'to', 'vendorId', 'status', 'paymentStatus'],
  statuses: DISPLAY_STATUSES,
  paymentStatuses: Object.values(PaymentStatus),
  columns: [
    text('invoiceNumber', 'Invoice'),
    text('vendor', 'Vendor'),
    date('invoiceDate', 'Invoice date'),
    date('dueDate', 'Due date'),
    text('currency', 'Currency'),
    amount('subtotal', 'Subtotal'),
    amount('taxTotal', 'Tax'),
    amount('total', 'Total'),
    text('status', 'Status'),
    text('approvalStatus', 'Approval'),
    text('paymentStatus', 'Payment'),
    amount('allocated', 'Paid', true),
  ],
  async load(db, filters) {
    const rows = await db.invoice.findMany({
      where: invoiceWhere(filters),
      orderBy: [{ invoiceDate: 'desc' }, { id: 'asc' }],
      take: TAKE,
      include: { vendor: { select: { name: true } } },
    });
    return bounded(rows).map((row) => ({
      id: row.id,
      invoiceNumber: row.invoiceNumber,
      vendor: row.vendor?.name ?? null,
      invoiceDate: day(row.invoiceDate),
      dueDate: day(row.dueDate),
      currency: row.currency,
      subtotal: money(row.subtotal),
      taxTotal: money(row.taxTotal),
      total: money(row.totalAmount),
      status: invoiceDisplayStatus(row),
      approvalStatus: row.approvalStatus,
      paymentStatus: row.paymentStatus,
      allocated: money(row.allocatedAmount),
    }));
  },
};

const duplicates: ReportDefinition = {
  type: 'duplicates',
  title: 'Duplicate invoices',
  capability: 'report.view',
  dateLabel: 'Invoice date',
  filters: ['from', 'to', 'vendorId', 'status'],
  statuses: Object.values(DuplicateDecision),
  columns: [
    date('detectedOn', 'Detected'),
    text('invoiceNumber', 'Invoice'),
    text('vendor', 'Vendor'),
    text('currency', 'Currency'),
    amount('total', 'Total'),
    text('matchedNumber', 'Matches invoice'),
    text('matchedCurrency', 'Its currency'),
    text('matchedTotal', 'Its total'),
    text('kind', 'Kind'),
    text('score', 'Score'),
    text('decision', 'Decision'),
  ],
  async load(db, { status, ...filters }) {
    const invoice = invoiceWhere(filters);
    const rows = await db.duplicateDetection.findMany({
      where: {
        decision: status as DuplicateDecision | undefined,
        invoice,
        matchedInvoice: { deletedAt: null },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: TAKE,
      include: {
        invoice: { include: { vendor: { select: { name: true } } } },
        matchedInvoice: {
          select: { invoiceNumber: true, currency: true, totalAmount: true },
        },
      },
    });
    return bounded(rows).map((row) => ({
      id: row.invoiceId,
      detectedOn: day(row.createdAt),
      invoiceNumber: row.invoice.invoiceNumber,
      vendor: row.invoice.vendor?.name ?? null,
      currency: row.invoice.currency,
      total: money(row.invoice.totalAmount),
      matchedNumber: row.matchedInvoice.invoiceNumber,
      matchedCurrency: row.matchedInvoice.currency,
      // Text, not money: it must not be added into this row's currency total.
      matchedTotal: money(row.matchedInvoice.totalAmount),
      kind: row.kind,
      score: row.score.toFixed(2),
      decision: row.decision,
    }));
  },
};

const tax: ReportDefinition = {
  type: 'tax',
  title: 'Tax summary',
  capability: 'report.view',
  dateLabel: 'Invoice date',
  filters: ['from', 'to', 'vendorId', 'status', 'paymentStatus'],
  statuses: DISPLAY_STATUSES,
  paymentStatuses: Object.values(PaymentStatus),
  columns: [
    text('currency', 'Currency'),
    text('kind', 'Tax'),
    text('rate', 'Rate %'),
    count('invoices', 'Invoices'),
    amount('taxAmount', 'Tax amount'),
  ],
  async load(db, filters) {
    // Rejected invoices and confirmed duplicates would overstate the tax.
    const rows = await db.invoiceTax.findMany({
      where: {
        amount: { not: null },
        invoice: {
          AND: [
            invoiceWhere(filters),
            {
              approvalStatus: { not: 'REJECTED' },
              duplicatesAsSubject: {
                none: { decision: 'CONFIRMED_DUPLICATE' },
              },
            },
          ],
        },
      },
      take: TAKE,
      select: {
        kind: true,
        rate: true,
        amount: true,
        invoiceId: true,
        invoice: { select: { currency: true } },
      },
    });
    const groups = new Map<
      string,
      {
        currency: string | null;
        kind: string;
        rate: string | null;
        invoiceIds: Set<string>;
        total: Money;
      }
    >();
    for (const row of bounded(rows)) {
      const currency = row.invoice.currency;
      const rate = row.rate?.toFixed() ?? null;
      const key = `${currency ?? ''}|${row.kind}|${rate ?? ''}`;
      const group = groups.get(key) ?? {
        currency,
        kind: row.kind,
        rate,
        invoiceIds: new Set<string>(),
        total: Money.zero(),
      };
      group.invoiceIds.add(row.invoiceId);
      group.total = group.total.add(Money.fromDecimal(row.amount!));
      groups.set(key, group);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, group]) => ({
        currency: group.currency,
        kind: group.kind,
        rate: group.rate,
        invoices: group.invoiceIds.size,
        taxAmount: group.total.toString(),
      }));
  },
};

/**
 * Everything extracted from each invoice, one row per line item (an invoice with
 * no line items still gets one row), so the export is a flat, complete dataset.
 */
const allDetails: ReportDefinition = {
  type: 'all-details',
  title: 'All details',
  capability: 'report.view',
  dateLabel: 'Invoice date',
  filters: ['from', 'to', 'vendorId', 'status', 'paymentStatus'],
  statuses: DISPLAY_STATUSES,
  paymentStatuses: Object.values(PaymentStatus),
  // Invoice-level amounts repeat on each line row, so they are text: a total would overstate them.
  columns: [
    text('invoiceNumber', 'Invoice'),
    date('invoiceDate', 'Invoice date'),
    date('dueDate', 'Due date'),
    text('currency', 'Currency'),
    text('poNumber', 'PO number'),
    text('paymentTerms', 'Payment terms'),
    text('invoiceType', 'Invoice type'),
    text('vendor', 'Vendor'),
    text('vendorAddress', 'Vendor address'),
    text('vendorEmail', 'Vendor email'),
    text('vendorPhone', 'Vendor phone'),
    text('vendorGstin', 'Vendor GSTIN'),
    text('vendorTaxRegNo', 'Vendor tax reg. no.'),
    text('customer', 'Customer'),
    text('customerGstin', 'Customer GSTIN'),
    count('lineNo', 'Line'),
    text('lineDescription', 'Description'),
    text('lineQuantity', 'Quantity'),
    text('lineUnit', 'Unit'),
    text('lineUnitPrice', 'Unit price'),
    text('lineDiscount', 'Line discount'),
    text('lineTaxRate', 'Line tax rate %'),
    text('lineTaxAmount', 'Line tax'),
    text('lineTotal', 'Line total'),
    text('subtotal', 'Subtotal'),
    text('discount', 'Discount'),
    text('taxableAmount', 'Taxable amount'),
    text('taxTotal', 'Tax'),
    text('shipping', 'Shipping'),
    text('total', 'Total'),
    text('taxBreakdown', 'Tax breakdown'),
    text('status', 'Status'),
    text('approvalStatus', 'Approval'),
    text('paymentStatus', 'Payment'),
    text('allocated', 'Paid', true),
  ],
  async load(db, filters) {
    // Bound the invoices, then expand to lines; a line cap guards the expansion.
    const rows = await db.invoice.findMany({
      where: invoiceWhere(filters),
      orderBy: [{ invoiceDate: 'desc' }, { id: 'asc' }],
      take: TAKE,
      include: {
        vendor: true,
        customer: true,
        taxes: { orderBy: { kind: 'asc' } },
        lineItems: { orderBy: { lineNo: 'asc' } },
      },
    });
    const out: ReportRow[] = [];
    for (const row of bounded(rows)) {
      const taxBreakdown =
        row.taxes
          .map((t) => {
            const rate = t.rate ? ` ${t.rate.toFixed()}%` : '';
            return `${t.label ?? t.kind}${rate}: ${t.amount ? money(t.amount) : 'n/a'}`;
          })
          .join('; ') || null;
      const header = {
        id: row.id,
        invoiceNumber: row.invoiceNumber,
        invoiceDate: day(row.invoiceDate),
        dueDate: day(row.dueDate),
        currency: row.currency,
        poNumber: row.poNumber,
        paymentTerms: row.paymentTerms,
        invoiceType: row.invoiceType,
        vendor: row.vendor?.name ?? null,
        vendorAddress: row.vendor?.address ?? null,
        vendorEmail: row.vendor?.email ?? null,
        vendorPhone: row.vendor?.phone ?? null,
        vendorGstin: row.vendor?.gstin ?? null,
        vendorTaxRegNo: row.vendor?.taxRegNo ?? null,
        customer: row.customer?.name ?? null,
        customerGstin: row.customer?.gstin ?? null,
        subtotal: money(row.subtotal),
        discount: money(row.discount),
        taxableAmount: money(row.taxableAmount),
        taxTotal: money(row.taxTotal),
        shipping: money(row.shipping),
        total: money(row.totalAmount),
        taxBreakdown,
        status: invoiceDisplayStatus(row),
        approvalStatus: row.approvalStatus,
        paymentStatus: row.paymentStatus,
        allocated: money(row.allocatedAmount),
      };
      const lines = row.lineItems.length > 0 ? row.lineItems : [null];
      for (const line of lines) {
        out.push({
          ...header,
          lineNo: line?.lineNo ?? null,
          lineDescription: line?.description ?? null,
          lineQuantity: line?.quantity?.toFixed() ?? null,
          lineUnit: line?.unit ?? null,
          lineUnitPrice: line?.unitPrice?.toFixed() ?? null,
          lineDiscount: line ? money(line.discount) : null,
          lineTaxRate: line?.taxRate?.toFixed() ?? null,
          lineTaxAmount: line ? money(line.taxAmount) : null,
          lineTotal: line ? money(line.lineTotal) : null,
        });
      }
    }
    return bounded(out);
  },
};

export const INVOICE_REPORTS = [invoices, allDetails, duplicates, tax];
