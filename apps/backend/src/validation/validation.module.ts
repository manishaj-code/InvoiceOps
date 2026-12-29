import { Module, OnModuleInit } from '@nestjs/common';
import { ExtractionModule } from '../extraction/extraction.module';
import { InvoiceEvents } from '../extraction/invoice-events';
import { ValidationController } from './validation.controller';
import { ValidationService } from './validation.service';

@Module({
  imports: [ExtractionModule],
  controllers: [ValidationController],
  providers: [ValidationService],
  exports: [ValidationService],
})
export class ValidationModule implements OnModuleInit {
  constructor(
    private readonly events: InvoiceEvents,
    private readonly validation: ValidationService,
  ) {}

  onModuleInit(): void {
    this.events.onProcessed(async (event) => {
      await this.validation.run(event.organizationId, event.invoiceId, {
        actorId: null,
        correlationId: event.jobId,
      });
    });
  }
}
