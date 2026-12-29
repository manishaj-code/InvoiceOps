import { Module } from '@nestjs/common';
import { AllocationService } from './allocation.service';
import { InvoicePaymentsController } from './invoice-payments.controller';
import { InvoicePaymentsService } from './invoice-payments.service';
import { PaymentQueryService } from './payment-query.service';
import { PaymentService } from './payment.service';
import { PaymentsController } from './payments.controller';
import { RowLocks } from './row-locks.service';

@Module({
  controllers: [PaymentsController, InvoicePaymentsController],
  providers: [
    PaymentService,
    AllocationService,
    PaymentQueryService,
    InvoicePaymentsService,
    RowLocks,
  ],
  exports: [
    PaymentService,
    AllocationService,
    InvoicePaymentsService,
    RowLocks,
  ],
})
export class PaymentsModule {}
