import { Module } from '@nestjs/common';
import { InvoicesModule } from '../invoices/invoices.module';
import { AiClient } from './ai-client';
import { ExtractionStore } from './extraction-store.service';
import { InvoiceEvents } from './invoice-events';
import { ExtractionPersistenceService } from './persistence/extraction-persistence.service';
import { ExtractionQueryService } from './query/extraction-query.service';
import { ExtractionController } from './query/extraction.controller';
import { ProviderStatusService } from './provider-status.service';
import { ProviderController } from './provider.controller';
import { CleanupStage } from './stages/cleanup.stage';
import { LocalExtractStage } from './stages/local-extract.stage';
import { NormalizeStage } from './stages/normalize.stage';
import { PersistStage } from './stages/persist.stage';
import { Pipeline } from './stages/pipeline';
import { PollTextractStage } from './stages/poll-textract.stage';
import { StartTextractStage } from './stages/start-textract.stage';
import { JobQueueService } from './worker/job-queue.service';
import { JobRunnerService } from './worker/job-runner.service';
import { StageRegistry } from './worker/stage-registry';
import { WorkerScheduler } from './worker/worker.scheduler';

@Module({
  imports: [InvoicesModule],
  controllers: [ProviderController, ExtractionController],
  providers: [
    AiClient,
    ProviderStatusService,
    ExtractionStore,
    ExtractionPersistenceService,
    ExtractionQueryService,
    InvoiceEvents,
    StartTextractStage,
    LocalExtractStage,
    PollTextractStage,
    NormalizeStage,
    PersistStage,
    CleanupStage,
    Pipeline,
    JobQueueService,
    JobRunnerService,
    StageRegistry,
    WorkerScheduler,
  ],
  exports: [StageRegistry, InvoiceEvents, AiClient, ProviderStatusService],
})
export class ExtractionModule {}
