// Detection, listing and decisions. Kept apart from DuplicatesModule, which the
// invoices module imports for the upload check.
import { Module, OnModuleInit } from '@nestjs/common';
import { ExtractionModule } from '../extraction/extraction.module';
import { InvoiceEvents } from '../extraction/invoice-events';
import { DuplicateController } from './duplicate.controller';
import { DuplicateService } from './duplicate.service';

@Module({
  imports: [ExtractionModule],
  controllers: [DuplicateController],
  providers: [DuplicateService],
  exports: [DuplicateService],
})
export class DuplicateReviewModule implements OnModuleInit {
  constructor(
    private readonly events: InvoiceEvents,
    private readonly duplicates: DuplicateService,
  ) {}

  onModuleInit(): void {
    this.events.onProcessed((event) =>
      this.duplicates.detect(event.organizationId, event.invoiceId, {
        actorId: null,
        correlationId: event.jobId,
      }),
    );
  }
}
