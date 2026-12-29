import { Module } from '@nestjs/common';
import { InvoicesModule } from '../invoices.module';
import { CorrectionsController } from './corrections.controller';
import { InvoiceChecksModule } from './invoice-checks.module';
import { InvoiceCorrectionService } from './invoice-correction.service';
import { InvoiceReviewService } from './invoice-review.service';

// Apart from InvoicesModule, which the modules it depends on already import.
@Module({
  imports: [InvoicesModule, InvoiceChecksModule],
  controllers: [CorrectionsController],
  providers: [InvoiceCorrectionService, InvoiceReviewService],
})
export class CorrectionsModule {}
