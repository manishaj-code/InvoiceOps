// API shapes for invoices: money as decimal strings, dates as YYYY-MM-DD.
import { DuplicateDecision, Prisma } from '@prisma/client';
import { Money } from '../common/money/money';
import { invoiceDisplayStatus } from './display-status';
import {
  RECONCILIATION_ALLOCATIONS,
  reconciliationStatus,
} from './reconciliation-status';

const NOT_DISMISSED = {
  where: { decision: { not: DuplicateDecision.DISMISSED } },
  select: { decision: true },
} as const;

export const LIST_INCLUDE = {
  vendor: { select: { id: true, name: true } },
  document: { select: { fileName: true } },
  emailAttachment: {
    select: {
      message: { select: { sender: true, subject: true, receivedAt: true } },
    },
  },
  // One row per other invoice: a pair matched in two ways is still one duplicate.
  duplicatesAsSubject: { ...NOT_DISMISSED, distinct: ['matchedInvoiceId'] },
  duplicatesAsMatch: { ...NOT_DISMISSED, distinct: ['invoiceId'] },
  allocations: RECONCILIATION_ALLOCATIONS,
} satisfies Prisma.InvoiceInclude;

export const DETAIL_INCLUDE = {
  ...LIST_INCLUDE,
  customer: { select: { id: true, name: true } },
  document: {
    select: {
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      sha256: true,
      pageCount: true,
      createdAt: true,
    },
  },
  jobs: { orderBy: { attempt: 'desc' }, take: 1 },
  extractions: {
    orderBy: { attempt: 'desc' },
    take: 1,
    select: { providerMode: true, normalizeState: true },
  },
  validations: {
    orderBy: { runAt: 'desc' },
    take: 1,
    select: { status: true },
  },
  _count: { select: { fields: true, lineItems: true, approvals: true } },
} satisfies Prisma.InvoiceInclude;

type ListRow = Prisma.InvoiceGetPayload<{ include: typeof LIST_INCLUDE }>;
type DetailRow = Prisma.InvoiceGetPayload<{ include: typeof DETAIL_INCLUDE }>;
export type JobRow = DetailRow['jobs'][number];

const money = (value: Prisma.Decimal | null) =>
  value === null ? null : Money.fromDecimal(value).toString();

const day = (value: Date | null) =>
  value === null ? null : value.toISOString().slice(0, 10);

function duplicateCounts(row: {
  duplicatesAsSubject: { decision: DuplicateDecision }[];
  duplicatesAsMatch: { decision: DuplicateDecision }[];
}) {
  const count = (
    pairs: { decision: DuplicateDecision }[],
    decision: DuplicateDecision,
  ) => pairs.filter((item) => item.decision === decision).length;
  const { duplicatesAsSubject: asCopy, duplicatesAsMatch: asOriginal } = row;
  return {
    // An open question concerns both invoices of the pair.
    pending: count([...asCopy, ...asOriginal], 'PENDING'),
    // Once answered, only the newer invoice is the duplicate.
    confirmed: count(asCopy, 'CONFIRMED_DUPLICATE'),
    copies: count(asOriginal, 'CONFIRMED_DUPLICATE'),
  };
}

/** The email an invoice arrived in; null for a manual upload. */
function emailOrigin({ emailAttachment }: ListRow | DetailRow) {
  if (!emailAttachment) return null;
  const { sender, subject, receivedAt } = emailAttachment.message;
  return { sender, subject, receivedAt: receivedAt.toISOString() };
}

export function invoiceSummary(row: ListRow | DetailRow) {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    vendor: row.vendor,
    invoiceDate: day(row.invoiceDate),
    dueDate: day(row.dueDate),
    currency: row.currency,
    totalAmount: money(row.totalAmount),
    processingStatus: row.processingStatus,
    reviewStatus: row.reviewStatus,
    approvalStatus: row.approvalStatus,
    paymentStatus: row.paymentStatus,
    reconciliationStatus: reconciliationStatus(row),
    displayStatus: invoiceDisplayStatus(row),
    fileName: row.document?.fileName ?? null,
    duplicates: duplicateCounts(row),
    isDemo: row.isDemo,
    source: row.source,
    email: emailOrigin(row),
    createdAt: row.createdAt.toISOString(),
  };
}

export function jobView(job: JobRow) {
  return {
    id: job.id,
    attempt: job.attempt,
    status: job.status,
    stage: job.stage,
    providerMode: job.providerMode,
    lastError: job.lastError,
    startedAt: job.startedAt?.toISOString() ?? null,
    nextRunAt: job.nextRunAt.toISOString(),
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

export function invoiceDetail(row: DetailRow) {
  const job = row.jobs[0];
  const extraction = row.extractions[0];
  return {
    ...invoiceSummary(row),
    customer: row.customer,
    poNumber: row.poNumber,
    paymentTerms: row.paymentTerms,
    invoiceType: row.invoiceType,
    taxRegime: row.taxRegime,
    subtotal: money(row.subtotal),
    discount: money(row.discount),
    taxableAmount: money(row.taxableAmount),
    taxTotal: money(row.taxTotal),
    shipping: money(row.shipping),
    amountPaidStated: money(row.amountPaidStated),
    balanceDueStated: money(row.balanceDueStated),
    allocatedAmount: money(row.allocatedAmount),
    validationStatus: row.validations[0]?.status ?? null,
    providerMode: extraction?.providerMode ?? job?.providerMode ?? null,
    normalizeState: extraction?.normalizeState ?? null,
    document: row.document && {
      ...row.document,
      createdAt: row.document.createdAt.toISOString(),
    },
    latestJob: job ? jobView(job) : null,
    counts: row._count,
    version: row.version,
    // Lets the UI say why a submitter cannot approve their own invoice.
    submittedById: row.submittedById,
    updatedAt: row.updatedAt.toISOString(),
  };
}
