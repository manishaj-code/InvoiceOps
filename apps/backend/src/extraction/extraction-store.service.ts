// The extraction record of one attempt, written as the pipeline advances so a
// restarted worker continues from stored results. Field rows are built in 4C.
import { Injectable } from '@nestjs/common';
import { NormalizeState, Prisma, ProcessingJob } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ExpenseResult, expenseResultSchema } from './contracts';

export interface NormalizationRecord {
  normalizeState: NormalizeState;
  bedrockModelId?: string;
  bedrockRegion?: string;
  promptVersion?: string;
  normalizedJson?: Prisma.InputJsonValue;
  normalizeMeta?: Prisma.InputJsonValue;
}

/** The provider operation recorded with a stored result. */
export function operationFor(mode: ExpenseResult['providerMode']): string {
  if (mode === 'DEMO') return 'DEMO_FIXTURE';
  return mode === 'LOCAL' ? 'LOCAL_EXTRACT' : 'StartExpenseAnalysis';
}

@Injectable()
export class ExtractionStore {
  constructor(private readonly prisma: PrismaService) {}

  /** Idempotent: polling the same finished job again rewrites the same row. */
  async saveResult(
    job: ProcessingJob,
    result: ExpenseResult,
    pagesComplete: boolean,
  ): Promise<void> {
    const data = {
      providerMode: result.providerMode,
      providerJobId: job.providerJobId,
      operation: operationFor(result.providerMode),
      rawResponse: result as unknown as Prisma.InputJsonValue,
      pagesComplete,
      pageCount: result.pageCount,
      warnings: result.warnings,
      startedAt: job.startedAt,
      finishedAt: new Date(),
    };
    await this.prisma.$transaction([
      this.prisma.invoiceExtraction.upsert({
        where: {
          invoiceId_attempt: {
            invoiceId: job.invoiceId,
            attempt: job.attempt,
          },
        },
        create: {
          ...data,
          organizationId: job.organizationId,
          invoiceId: job.invoiceId,
          attempt: job.attempt,
        },
        update: data,
      }),
      this.prisma.invoiceDocument.updateMany({
        where: this.ownInvoice(job),
        data: { pageCount: result.pageCount },
      }),
    ]);
  }

  /** A finished local result for this attempt exists (every page was read). */
  async hasCompleteLocalResult(job: ProcessingJob): Promise<boolean> {
    const found = await this.prisma.invoiceExtraction.findFirst({
      where: {
        ...this.ownInvoice(job),
        attempt: job.attempt,
        providerMode: 'LOCAL',
        pagesComplete: true,
      },
      select: { id: true },
    });
    return found !== null;
  }

  async loadResult(job: ProcessingJob): Promise<ExpenseResult> {
    const extraction = await this.prisma.invoiceExtraction.findFirstOrThrow({
      where: { ...this.ownInvoice(job), attempt: job.attempt },
      select: { rawResponse: true },
    });
    return expenseResultSchema.parse(extraction.rawResponse);
  }

  async saveNormalization(
    job: ProcessingJob,
    record: NormalizationRecord,
  ): Promise<void> {
    await this.prisma.invoiceExtraction.updateMany({
      where: { ...this.ownInvoice(job), attempt: job.attempt },
      data: record,
    });
  }

  private ownInvoice(job: ProcessingJob) {
    return {
      organizationId: job.organizationId,
      invoiceId: job.invoiceId,
    };
  }
}
