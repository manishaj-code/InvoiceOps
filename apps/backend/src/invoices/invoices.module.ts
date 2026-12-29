import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { DuplicatesModule } from '../duplicates/duplicates.module';
import { InvoiceDocumentService } from './invoice-document.service';
import { InvoiceProcessingService } from './invoice-processing.service';
import { InvoiceQueryService } from './invoice-query.service';
import { InvoiceStateService } from './invoice-state.service';
import { InvoiceProjectionService } from './projection/invoice-projection.service';
import { InvoicesController } from './invoices.controller';
import { InvoiceUploadService } from './upload/invoice-upload.service';
import { uploadOptions } from './upload/upload.config';

@Module({
  imports: [
    DuplicatesModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: uploadOptions,
    }),
  ],
  controllers: [InvoicesController],
  providers: [
    InvoiceQueryService,
    InvoiceUploadService,
    InvoiceDocumentService,
    InvoiceProcessingService,
    InvoiceStateService,
    InvoiceProjectionService,
  ],
  exports: [
    InvoiceStateService,
    InvoiceProjectionService,
    InvoiceUploadService,
    InvoiceQueryService,
  ],
})
export class InvoicesModule {}
