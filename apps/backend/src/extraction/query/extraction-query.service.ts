// Read model of `GET /invoices/:id/extraction` (docs/09).
import { Injectable } from '@nestjs/common';
import type {
  FieldCorrection,
  InvoiceField,
  InvoiceLineItem,
  InvoiceTax,
  Prisma,
} from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { Money } from '../../common/money/money';
import { TenantPrisma } from '../../prisma/tenant-prisma';

const decimal = (value: Prisma.Decimal | null) => value?.toFixed() ?? null;
const money = (value: Prisma.Decimal | null) =>
  value === null ? null : Money.fromDecimal(value).toString();
/** Provider confidence is a score, not money. */
const score = (value: Prisma.Decimal | null) => value?.toNumber() ?? null;

type FieldRow = InvoiceField & { corrections: FieldCorrection[] };

function fieldView(field: FieldRow, names: Map<string, string>) {
  return {
    id: field.id,
    fieldKey: field.fieldKey,
    group: field.group,
    rawText: field.rawText,
    extractedValue: field.extractedValue,
    normalizedValue: field.normalizedValue,
    currentValue: field.currentValue,
    source: field.source,
    confidence: score(field.confidence),
    page: field.page,
    bbox: field.bbox,
    polygon: field.polygon,
    evidence: field.evidence,
    transformation: field.transformation,
    reviewRequired: field.reviewRequired,
    correctedAt: field.correctedAt?.toISOString() ?? null,
    correctedBy: names.get(field.correctedById ?? '') ?? null,
    /** Set when a person confirmed the reading as it stands ("Mark as reviewed"). */
    reviewedAt: field.reviewedAt?.toISOString() ?? null,
    reviewedBy: names.get(field.reviewedById ?? '') ?? null,
    /** Manual changes to this value, newest first. */
    corrections: field.corrections.map((change) => ({
      id: change.id,
      previousValue: change.previousValue,
      newValue: change.newValue,
      reason: change.reason,
      userName: names.get(change.userId) ?? null,
      createdAt: change.createdAt.toISOString(),
    })),
  };
}

function lineView(line: InvoiceLineItem) {
  return {
    id: line.id,
    lineNo: line.lineNo,
    description: line.description,
    quantity: decimal(line.quantity),
    unit: line.unit,
    unitPrice: decimal(line.unitPrice),
    discount: money(line.discount),
    taxRate: decimal(line.taxRate),
    taxAmount: money(line.taxAmount),
    lineTotal: money(line.lineTotal),
    page: line.page,
    bbox: line.bbox,
    confidence: score(line.confidence),
    cells: line.cells,
    source: line.source,
    reviewRequired: line.reviewRequired,
  };
}

function taxView(tax: InvoiceTax) {
  return {
    id: tax.id,
    kind: tax.kind,
    label: tax.label,
    rate: decimal(tax.rate),
    amount: money(tax.amount),
    page: tax.page,
    bbox: tax.bbox,
    confidence: score(tax.confidence),
  };
}

const warningList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];

@Injectable()
export class ExtractionQueryService {
  constructor(private readonly tenant: TenantPrisma) {}

  async get(organizationId: string, invoiceId: string, includeRaw: boolean) {
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      select: { id: true },
    });
    if (!invoice) throw new AppException('NOT_FOUND', 'Invoice not found');

    const [extraction, fields, lines, taxes] = await Promise.all([
      db.invoiceExtraction.findFirst({
        where: { invoiceId },
        orderBy: { attempt: 'desc' },
      }),
      db.invoiceField.findMany({
        where: { invoiceId },
        orderBy: { fieldKey: 'asc' },
        include: { corrections: { orderBy: { createdAt: 'desc' } } },
      }),
      db.invoiceLineItem.findMany({
        where: { invoiceId },
        orderBy: { lineNo: 'asc' },
      }),
      db.invoiceTax.findMany({
        where: { invoiceId },
        orderBy: { kind: 'asc' },
      }),
    ]);
    const job = extraction
      ? await db.processingJob.findFirst({
          where: { invoiceId, attempt: extraction.attempt },
          select: { id: true },
        })
      : null;
    const names = await this.correctorNames(organizationId, fields);
    const normalizedWarnings = (
      extraction?.normalizedJson as { warnings?: unknown } | null
    )?.warnings;

    return {
      providerMode: extraction?.providerMode ?? null,
      operation: extraction?.operation ?? null,
      jobId: job?.id ?? null,
      pagesComplete: extraction?.pagesComplete ?? null,
      pageCount: extraction?.pageCount ?? null,
      warnings: [
        ...warningList(extraction?.warnings),
        ...warningList(normalizedWarnings),
      ],
      normalize: {
        state: extraction?.normalizeState ?? 'NOT_RUN',
        modelId: extraction?.bedrockModelId ?? null,
        region: extraction?.bedrockRegion ?? null,
        promptVersion: extraction?.promptVersion ?? null,
        meta: extraction?.normalizeMeta ?? null,
      },
      fields: fields.map((field) => fieldView(field, names)),
      lineItems: lines.map(lineView),
      taxes: taxes.map(taxView),
      summary: {
        totalFields: fields.length,
        fieldsNeedingReview: fields.filter((f) => f.reviewRequired).length,
        fieldsWithoutLocation: fields.filter((f) => f.bbox === null).length,
      },
      ...(includeRaw && { raw: extraction?.rawResponse ?? null }),
    };
  }

  /** InvoiceField has no user relation; names come from memberships. */
  private async correctorNames(organizationId: string, fields: FieldRow[]) {
    const ids = fields.flatMap((field) => [
      ...(field.correctedById ? [field.correctedById] : []),
      ...(field.reviewedById ? [field.reviewedById] : []),
      ...field.corrections.map((change) => change.userId),
    ]);
    if (ids.length === 0) return new Map<string, string>();
    const members = await this.tenant
      .forOrg(organizationId)
      .organizationMember.findMany({
        where: { userId: { in: ids } },
        select: { user: { select: { id: true, name: true } } },
      });
    return new Map(members.map((m) => [m.user.id, m.user.name]));
  }
}
