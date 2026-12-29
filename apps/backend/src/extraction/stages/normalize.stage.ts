// NORMALIZE: optional. The extraction stands on its own, so a model that is not
// configured or keeps failing is recorded and the pipeline continues.
import { Injectable, Logger } from '@nestjs/common';
import { Prisma, ProcessingJob } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AiClient, AiServiceError } from '../ai-client';
import { ExtractionStore } from '../extraction-store.service';
import { StageHandler, StageOutcome } from '../worker/job-types';
import { toJobError } from './job-errors';

const NOT_CONFIGURED = 'BEDROCK_NOT_CONFIGURED';

@Injectable()
export class NormalizeStage implements StageHandler {
  readonly startsProcessing = true;
  private readonly logger = new Logger(NormalizeStage.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiClient,
    private readonly store: ExtractionStore,
  ) {}

  async run(job: ProcessingJob): Promise<StageOutcome> {
    if (job.providerMode === 'LOCAL') {
      // The local pipeline has no model: record that, never call the service.
      await this.store.saveNormalization(job, {
        normalizeState: 'UNAVAILABLE',
        normalizeMeta: { reason: 'LOCAL_MODE' },
      });
      return { type: 'next', stage: 'PERSIST' };
    }
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: job.organizationId },
      select: { baseCurrency: true, locale: true },
    });
    const result = await this.store.loadResult(job);

    try {
      const { providerMode, normalization } = await this.ai.normalize({
        // The raw pages are stored already; the model only needs mapped text.
        result: { ...result, rawPages: [] },
        context: {
          defaultCurrency: organization.baseCurrency,
          locale: organization.locale,
          dateFormatHint: organization.locale === 'en-US' ? 'MDY' : 'DMY',
        },
      });
      await this.store.saveNormalization(job, {
        normalizeState: 'SUCCEEDED',
        bedrockModelId: normalization.meta.modelId,
        bedrockRegion: normalization.meta.region,
        promptVersion: normalization.meta.promptVersion,
        normalizedJson: normalization as unknown as Prisma.InputJsonValue,
        normalizeMeta: {
          ...normalization.meta,
          providerMode,
        },
      });
    } catch (error) {
      if (!(error instanceof AiServiceError)) throw error;
      const unconfigured = error.code === NOT_CONFIGURED;
      if (error.retryable && job.attempts < job.maxAttempts) {
        throw toJobError(error);
      }
      this.logger.warn(
        `Invoice ${job.invoiceId} continues without normalization: ${error.code}`,
      );
      await this.store.saveNormalization(job, {
        normalizeState: unconfigured ? 'UNAVAILABLE' : 'FAILED',
        normalizeMeta: { errorCode: error.code },
      });
    }
    return { type: 'next', stage: 'PERSIST' };
  }
}
