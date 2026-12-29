// Turns the stored extraction of one attempt into fields, line items, taxes and
// invoice columns, all in one transaction. Re-running it gives the same rows.
import { Injectable } from '@nestjs/common';
import { Prisma, ProcessingJob } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { InvoiceProjectionService } from '../../invoices/projection/invoice-projection.service';
import { OrgClient, TenantPrisma } from '../../prisma/tenant-prisma';
import { expenseResultSchema } from '../contracts';
import { BuildContext, BuiltField, buildFields } from './field-builder';
import { buildLines } from './line-builder';
import { storedNormalizationSchema } from './normalization.schema';
import { matchParty, PartyMatch } from './party-match';
import { customerCandidates, vendorCandidates } from './party-queries';
import { dateOrder } from './value-parsers';
import {
  createVendorRecord,
  vendorDraft,
  type VendorDraft,
  type VendorWriter,
} from './vendor-from-fields';

// Generous because every statement is a round trip to a remote database.
const TRANSACTION = { maxWait: 15_000, timeout: 90_000 };

const json = (value: unknown) =>
  value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);

@Injectable()
export class ExtractionPersistenceService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly projection: InvoiceProjectionService,
    private readonly audit: AuditService,
  ) {}

  async persist(job: ProcessingJob): Promise<void> {
    const { organizationId, invoiceId, attempt } = job;
    const db = this.tenant.forOrg(organizationId);
    const [extraction, organization] = await Promise.all([
      db.invoiceExtraction.findFirstOrThrow({
        where: { invoiceId, attempt },
      }),
      db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    ]);
    const result = expenseResultSchema.parse(extraction.rawResponse);
    const normalization =
      extraction.normalizedJson === null
        ? null
        : storedNormalizationSchema.parse(extraction.normalizedJson);
    const context: BuildContext = {
      locale: organization.locale,
      dateOrder: dateOrder(organization.locale),
      confidenceLow: organization.confidenceLow,
    };
    const fields = buildFields(result, normalization, context);
    const lines = buildLines(result, normalization, context);
    const parties = await this.resolveParties(db, fields);

    await db.$transaction(async (tx) => {
      // Values a person corrected stay theirs; only the reading is refreshed.
      const corrected = await tx.invoiceField.findMany({
        where: { invoiceId, correctedAt: { not: null } },
        select: { id: true, fieldKey: true },
      });
      const kept = new Set(corrected.map((f) => f.fieldKey));
      const rows = fields.map((field) => ({
        ...field,
        polygon: json(field.polygon),
        bbox: json(field.bbox),
        evidence: field.evidence,
        confidence: field.confidence?.toFixed(2) ?? null,
        organizationId,
        invoiceId,
        extractionId: extraction.id,
      }));

      await tx.invoiceField.deleteMany({
        where: { invoiceId, correctedAt: null },
      });
      await tx.invoiceField.createMany({
        data: rows.filter((row) => !kept.has(row.fieldKey)),
      });
      for (const existing of corrected) {
        const row = rows.find((r) => r.fieldKey === existing.fieldKey);
        if (!row) continue;
        await tx.invoiceField.updateMany({
          where: { id: existing.id },
          data: {
            rawText: row.rawText,
            extractedValue: row.extractedValue,
            normalizedValue: row.normalizedValue,
            confidence: row.confidence,
            page: row.page,
            bbox: row.bbox,
            polygon: row.polygon,
            evidence: row.evidence,
            transformation: row.transformation,
            extractionId: row.extractionId,
          },
        });
      }

      await tx.invoiceLineItem.deleteMany({ where: { invoiceId } });
      await tx.invoiceLineItem.createMany({
        data: lines.map((line) => ({
          ...line,
          bbox: json(line.bbox),
          cells: line.cells,
          confidence: line.confidence?.toFixed(2) ?? null,
          organizationId,
          invoiceId,
        })),
      });

      // An existing link may be a person's choice, so it is not replaced.
      const vendorId =
        parties.vendorId ??
        (await this.createUnmatchedVendor(
          tx,
          organizationId,
          invoiceId,
          parties,
        ));
      if (vendorId) {
        await tx.invoice.updateMany({
          where: { id: invoiceId, vendorId: null },
          data: { vendorId },
        });
      }
      if (parties.customerId) {
        await tx.invoice.updateMany({
          where: { id: invoiceId, customerId: null },
          data: { customerId: parties.customerId },
        });
      }
      await this.projection.project(tx, organizationId, invoiceId);
      await this.audit.log(
        {
          organizationId,
          actorId: null,
          action: 'invoice.extraction_saved',
          entityType: 'Invoice',
          entityId: invoiceId,
          after: {
            jobId: job.id,
            attempt,
            fields: fields.length,
            lineItems: lines.length,
          },
          correlationId: job.id,
        },
        tx,
      );
    }, TRANSACTION);
  }

  /** Links exact matches and records similar names on the field for review. */
  private async resolveParties(db: OrgClient, fields: BuiltField[]) {
    const [vendors, customers] = await Promise.all([
      vendorCandidates(db),
      customerCandidates(db),
    ]);
    const field = (key: string) => fields.find((f) => f.fieldKey === key);
    const value = (key: string) => field(key)?.currentValue ?? null;
    const flag = (key: string, match: PartyMatch) => {
      const target = field(key);
      if (!target || match.suggestions.length === 0) return;
      target.reviewRequired = true;
      target.evidence = {
        ...target.evidence,
        note: `Similar to: ${match.suggestions.map((s) => s.name).join(', ')}`,
      };
    };

    const vendor = matchParty(
      vendors,
      value('vendor.name'),
      value('vendor.gstin'),
    );
    const customer = matchParty(
      customers,
      value('customer.name'),
      value('customer.gstin'),
    );
    flag('vendor.name', vendor);
    flag('customer.name', customer);
    return {
      vendorId: vendor.linkedId,
      customerId: customer.linkedId,
      // Only a vendor nothing resembles is created; a similar one is a person's call.
      newVendor:
        vendor.linkedId || vendor.suggestions.length
          ? null
          : vendorDraft(value, value('invoice.currency')),
    };
  }

  /** The invoice names a vendor that is not stored yet: add it, so it can be paid. */
  private async createUnmatchedVendor(
    tx: VendorWriter & Parameters<AuditService['log']>[1],
    organizationId: string,
    invoiceId: string,
    parties: { newVendor: VendorDraft | null },
  ): Promise<string | null> {
    if (!parties.newVendor) return null;
    const vendor = await createVendorRecord(
      tx,
      organizationId,
      parties.newVendor,
    );
    await this.audit.log(
      {
        organizationId,
        actorId: null,
        action: 'vendor.create',
        entityType: 'Vendor',
        entityId: vendor.id,
        after: {
          name: vendor.name,
          gstin: vendor.gstin,
          createdFromInvoice: invoiceId,
        },
        correlationId: invoiceId,
      },
      tx,
    );
    return vendor.id;
  }
}
