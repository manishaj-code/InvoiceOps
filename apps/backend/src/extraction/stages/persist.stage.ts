// PERSIST: saves fields, line items and invoice columns, then announces the
// invoice. The job itself succeeds after CLEANUP.
import { Injectable } from '@nestjs/common';
import { ProcessingJob } from '@prisma/client';
import { InvoiceEvents } from '../invoice-events';
import { ExtractionPersistenceService } from '../persistence/extraction-persistence.service';
import { StageHandler, StageOutcome } from '../worker/job-types';

@Injectable()
export class PersistStage implements StageHandler {
  readonly startsProcessing = true;

  constructor(
    private readonly persistence: ExtractionPersistenceService,
    private readonly events: InvoiceEvents,
  ) {}

  async run(job: ProcessingJob): Promise<StageOutcome> {
    await this.persistence.persist(job);
    await this.events.emitProcessed({
      organizationId: job.organizationId,
      invoiceId: job.invoiceId,
      jobId: job.id,
      attempt: job.attempt,
    });
    return { type: 'next', stage: 'CLEANUP' };
  }
}
