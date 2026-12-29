import { Module } from '@nestjs/common';
import { InvoiceChecksModule } from '../invoices/corrections/invoice-checks.module';
import { PaymentsModule } from '../payments/payments.module';
import { InvoiceVendorController } from './invoice-vendor.controller';
import { InvoiceVendorService } from './invoice-vendor.service';
import { VendorHistoryService } from './vendor-history.service';
import { VendorMergeService } from './vendor-merge.service';
import { VendorService } from './vendor.service';
import { VendorsController } from './vendors.controller';

@Module({
  imports: [InvoiceChecksModule, PaymentsModule],
  controllers: [VendorsController, InvoiceVendorController],
  providers: [
    VendorService,
    VendorHistoryService,
    VendorMergeService,
    InvoiceVendorService,
  ],
})
export class VendorsModule {}
