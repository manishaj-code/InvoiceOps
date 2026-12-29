// Finds possible duplicates of one invoice and records a person's decision. It
// never rejects anything (docs/14). A pair is one question, whichever side asks.
import { Injectable } from '@nestjs/common';
import { DuplicateDecision, DuplicateKind, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AppException } from '../common/exceptions/app.exception';
import { normalizeName } from '../common/normalize/identifiers';
import { invoiceSummary, LIST_INCLUDE } from '../invoices/invoice.views';
import { OrgClient, TenantPrisma } from '../prisma/tenant-prisma';
import { Comparable, Match, scorePair } from './scoring';

// Generous because every statement is a round trip to a remote database.
const TRANSACTION = { maxWait: 15_000, timeout: 60_000 };

const COMPARE_SELECT = {
  id: true,
  createdAt: true,
  vendorId: true,
  invoiceNumberNorm: true,
  totalAmount: true,
  currency: true,
  invoiceDate: true,
  vendor: { select: { name: true, gstin: true } },
  fields: {
    where: { fieldKey: { in: ['vendor.name', 'vendor.gstin'] } },
    select: { fieldKey: true, currentValue: true },
  },
} satisfies Prisma.InvoiceSelect;

type CompareRow = Prisma.InvoiceGetPayload<{ select: typeof COMPARE_SELECT }>;

export interface DetectContext {
  actorId: string | null;
  correlationId?: string;
  ip?: string;
}

const notFound = () => new AppException('NOT_FOUND', 'Invoice not found');

function comparable(row: CompareRow): Comparable {
  const field = (key: string) =>
    row.fields.find((f) => f.fieldKey === key)?.currentValue?.trim() || null;
  const name = row.vendor?.name ?? field('vendor.name');
  const gstin = row.vendor?.gstin ?? field('vendor.gstin');
  return {
    vendorId: row.vendorId,
    vendorName: name ? normalizeName(name) : null,
    vendorGstin: gstin ? gstin.replace(/\s/g, '').toUpperCase() : null,
    numberNorm: row.invoiceNumberNorm,
    total: row.totalAmount?.toFixed() ?? null,
    currency: row.currency,
    date: row.invoiceDate?.toISOString().slice(0, 10) ?? null,
  };
}

const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);

interface Found {
  other: CompareRow;
  match: Match;
}

@Injectable()
export class DuplicateService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
  ) {}

  /**
   * Re-running gives the same rows: known pairs are refreshed, dismissed pairs
   * stay dismissed and undecided matches that no longer hold are removed.
   */
  async detect(
    organizationId: string,
    invoiceId: string,
    context: DetectContext = { actorId: null },
  ): Promise<void> {
    const db = this.tenant.forOrg(organizationId);
    const subject = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      select: COMPARE_SELECT,
    });
    if (!subject) throw notFound();

    const found = await this.matches(db, subject);
    const existing = await db.duplicateDetection.findMany({
      where: { OR: [{ invoiceId }, { matchedInvoiceId: invoiceId }] },
    });

    const creates: Prisma.DuplicateDetectionCreateManyInput[] = [];
    const updates: { id: string; match: Match }[] = [];
    const current = new Set<string>();

    for (const { other, match } of found) {
      const key = pairKey(invoiceId, other.id);
      const pair = existing.filter(
        (row) => pairKey(row.invoiceId, row.matchedInvoiceId) === key,
      );
      if (pair.some((row) => row.decision === 'DISMISSED')) continue;
      const same = pair.find((row) => row.kind === match.kind);
      if (same) {
        current.add(same.id);
        updates.push({ id: same.id, match });
        continue;
      }
      // The newer invoice is the one in question (docs/14).
      const older = other.createdAt <= subject.createdAt;
      const known = pair[0];
      creates.push({
        organizationId,
        invoiceId: known?.invoiceId ?? (older ? invoiceId : other.id),
        matchedInvoiceId:
          known?.matchedInvoiceId ?? (older ? other.id : invoiceId),
        kind: match.kind,
        score: match.score.toFixed(4),
        reasons: match.reasons as unknown as Prisma.InputJsonValue,
        decision: pair.some((row) => row.decision === 'CONFIRMED_DUPLICATE')
          ? 'CONFIRMED_DUPLICATE'
          : 'PENDING',
      });
    }

    const stale = existing
      .filter(
        (row) =>
          row.kind !== DuplicateKind.EXACT_DOCUMENT &&
          row.decision === 'PENDING' &&
          !current.has(row.id),
      )
      .map((row) => row.id);

    if (!creates.length && !updates.length && !stale.length) return;

    await db.$transaction(async (tx) => {
      for (const { id, match } of updates) {
        await tx.duplicateDetection.updateMany({
          where: { id },
          data: {
            score: match.score.toFixed(4),
            reasons: match.reasons as unknown as Prisma.InputJsonValue,
          },
        });
      }
      if (stale.length) {
        await tx.duplicateDetection.deleteMany({
          where: { id: { in: stale } },
        });
      }
      if (creates.length) {
        await tx.duplicateDetection.createMany({
          data: creates,
          skipDuplicates: true,
        });
      }
      if (creates.length || stale.length) {
        await this.audit.log(
          {
            organizationId,
            actorId: context.actorId,
            action: 'duplicate.detected',
            entityType: 'Invoice',
            entityId: invoiceId,
            after: {
              added: creates.map(({ invoiceId: newer, ...row }) => ({
                invoiceId: newer,
                matchedInvoiceId: row.matchedInvoiceId,
                kind: row.kind,
              })),
              removed: stale.length,
            },
            correlationId: context.correlationId,
            ip: context.ip,
          },
          tx,
        );
      }
    }, TRANSACTION);
  }

  private async matches(db: OrgClient, subject: CompareRow): Promise<Found[]> {
    const or: Prisma.InvoiceWhereInput[] = [
      ...(subject.vendorId ? [{ vendorId: subject.vendorId }] : []),
      ...(subject.invoiceNumberNorm
        ? [{ invoiceNumberNorm: subject.invoiceNumberNorm }]
        : []),
      ...(subject.totalAmount ? [{ totalAmount: subject.totalAmount }] : []),
    ];
    if (!or.length) return [];
    const candidates = await db.invoice.findMany({
      where: { id: { not: subject.id }, deletedAt: null, OR: or },
      select: COMPARE_SELECT,
    });
    const own = comparable(subject);
    return candidates.flatMap((other) => {
      const match = scorePair(own, comparable(other));
      return match ? [{ other, match }] : [];
    });
  }

  async list(organizationId: string, invoiceId: string) {
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      select: { id: true },
    });
    if (!invoice) throw notFound();

    const rows = await db.duplicateDetection.findMany({
      where: {
        OR: [{ invoiceId }, { matchedInvoiceId: invoiceId }],
        invoice: { deletedAt: null },
        matchedInvoice: { deletedAt: null },
      },
      include: {
        invoice: { include: LIST_INCLUDE },
        matchedInvoice: { include: LIST_INCLUDE },
      },
      orderBy: [{ score: 'desc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => {
      const isNewer = row.invoiceId === invoiceId;
      return {
        id: row.id,
        kind: row.kind,
        score: row.score.toFixed(4),
        reasons: row.reasons,
        decision: row.decision,
        decidedAt: row.decidedAt?.toISOString() ?? null,
        /** Whether the requested invoice is the one that may be the copy. */
        isNewer,
        matched: invoiceSummary(isNewer ? row.matchedInvoice : row.invoice),
      };
    });
  }

  /** The decision answers the pair, so every kind recorded for it follows. */
  async decide(
    organizationId: string,
    detectionId: string,
    decision: DuplicateDecision,
    context: DetectContext & { actorId: string },
  ) {
    const db = this.tenant.forOrg(organizationId);
    const row = await db.duplicateDetection.findFirst({
      where: { id: detectionId },
    });
    if (!row) throw new AppException('NOT_FOUND', 'Duplicate match not found');

    const pair: Prisma.DuplicateDetectionWhereInput = {
      OR: [
        { invoiceId: row.invoiceId, matchedInvoiceId: row.matchedInvoiceId },
        { invoiceId: row.matchedInvoiceId, matchedInvoiceId: row.invoiceId },
      ],
    };
    const result = {
      id: row.id,
      invoiceId: row.invoiceId,
      matchedInvoiceId: row.matchedInvoiceId,
      decision,
    };
    if (row.decision === decision) return result;

    await db.$transaction(async (tx) => {
      await tx.duplicateDetection.updateMany({
        where: pair,
        data: {
          decision,
          decidedById: context.actorId,
          decidedAt: new Date(),
        },
      });
      await this.audit.log(
        {
          organizationId,
          actorId: context.actorId,
          action: 'duplicate.decided',
          entityType: 'Invoice',
          entityId: row.invoiceId,
          before: { decision: row.decision },
          after: { decision, matchedInvoiceId: row.matchedInvoiceId },
          correlationId: context.correlationId,
          ip: context.ip,
        },
        tx,
      );
    }, TRANSACTION);
    return result;
  }
}
