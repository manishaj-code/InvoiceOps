import { Module } from '@nestjs/common';
import { DuplicateReviewModule } from '../../duplicates/duplicate-review.module';
import { ValidationModule } from '../../validation/validation.module';
import { InvoiceChecksService } from './invoice-checks.service';

/** Duplicate detection and validation, run together after a person's action. */
@Module({
  imports: [DuplicateReviewModule, ValidationModule],
  providers: [InvoiceChecksService],
  exports: [InvoiceChecksService],
})
export class InvoiceChecksModule {}
