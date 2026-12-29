import { Module } from '@nestjs/common';
import { InvoiceChecksModule } from '../invoices/corrections/invoice-checks.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { PaymentsModule } from '../payments/payments.module';
import { DecisionController } from './decision.controller';
import { DecisionService } from './decision.service';
import { QueueController } from './queue.controller';
import { QueueService } from './queue.service';
import { SubmissionController } from './submission.controller';
import { SubmissionService } from './submission.service';

@Module({
  imports: [InvoicesModule, InvoiceChecksModule, PaymentsModule],
  controllers: [SubmissionController, DecisionController, QueueController],
  providers: [SubmissionService, DecisionService, QueueService],
  exports: [SubmissionService, DecisionService],
})
export class ApprovalsModule {}
