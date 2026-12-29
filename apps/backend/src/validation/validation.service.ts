// Runs validation for one invoice and keeps every run (docs/13). The latest row
// is the one that gates submission and approval.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AppException } from '../common/exceptions/app.exception';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { validate } from './engine';
import type { RuleResult } from './rules/types';
import { toValidationInput, VALIDATION_INCLUDE } from './validation-input';

const HISTORY_LIMIT = 20;
// Generous because every statement is a round trip to a remote database.
const TRANSACTION = { maxWait: 15_000, timeout: 30_000 };

export interface RunContext {
  /** null for the pipeline and the seed. */
  actorId: string | null;
  correlationId?: string;
  ip?: string;
}

const notFound = () => new AppException('NOT_FOUND', 'Invoice not found');

const view = (row: {
  id: string;
  status: string;
  results: Prisma.JsonValue;
  runAt: Date;
}) => ({
  id: row.id,
  status: row.status,
  results: row.results as unknown as RuleResult[],
  runAt: row.runAt.toISOString(),
});

@Injectable()
export class ValidationService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
  ) {}

  async run(organizationId: string, invoiceId: string, context: RunContext) {
    const db = this.tenant.forOrg(organizationId);
    const [invoice, organization] = await Promise.all([
      db.invoice.findFirst({
        where: { id: invoiceId, deletedAt: null },
        include: VALIDATION_INCLUDE,
      }),
      db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    ]);
    if (!invoice) throw notFound();

    const { status, results } = validate(
      toValidationInput(invoice, {
        moneyScale: organization.moneyScale,
        roundingTolerance: organization.roundingTolerance.toFixed(),
        confidenceLow: organization.confidenceLow,
        taxRegime: invoice.taxRegime ?? organization.taxRegime,
        requireLineItems: organization.requireLineItems,
      }),
    );
    const failedCodes = results
      .filter((r) => r.status === 'FAILED')
      .map((r) => r.code);

    const saved = await db.$transaction(async (tx) => {
      const row = await tx.invoiceValidation.create({
        data: {
          organizationId,
          invoiceId,
          status,
          results: results as unknown as Prisma.InputJsonValue,
        },
      });
      // An invoice waiting for approval goes back to review if it fails now.
      if (status === 'INVALID') {
        await tx.invoice.updateMany({
          where: {
            id: invoiceId,
            reviewStatus: 'REVIEWED',
            approvalStatus: 'PENDING',
          },
          data: { reviewStatus: 'NEEDS_REVIEW' },
        });
      }
      await this.audit.log(
        {
          organizationId,
          actorId: context.actorId,
          action: 'invoice.validated',
          entityType: 'Invoice',
          entityId: invoiceId,
          after: { status, failed: failedCodes },
          correlationId: context.correlationId,
          ip: context.ip,
        },
        tx,
      );
      return row;
    }, TRANSACTION);
    return view(saved);
  }

  /** Latest result plus the status of earlier runs, newest first. */
  async get(organizationId: string, invoiceId: string) {
    const db = this.tenant.forOrg(organizationId);
    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      select: {
        validations: { orderBy: { runAt: 'desc' }, take: HISTORY_LIMIT },
      },
    });
    if (!invoice) throw notFound();
    const runs = invoice.validations.map(view);
    return {
      latest: runs[0] ?? null,
      history: runs.map(({ id, status, runAt, results }) => ({
        id,
        status,
        runAt,
        failed: results.filter((r) => r.status === 'FAILED').length,
      })),
    };
  }

  /** The "validate" button: only an extracted invoice has something to check. */
  async revalidate(
    organizationId: string,
    invoiceId: string,
    context: RunContext,
  ) {
    const invoice = await this.tenant.forOrg(organizationId).invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      select: { processingStatus: true },
    });
    if (!invoice) throw notFound();
    if (invoice.processingStatus !== 'SUCCEEDED') {
      throw new AppException(
        'INVALID_STATE_TRANSITION',
        'Only a processed invoice can be validated',
      );
    }
    return this.run(organizationId, invoiceId, context);
  }
}
