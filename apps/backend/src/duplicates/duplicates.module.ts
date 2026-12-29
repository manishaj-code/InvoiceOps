import { Module } from '@nestjs/common';
import { ExactDocumentService } from './exact-document.service';

@Module({
  providers: [ExactDocumentService],
  exports: [ExactDocumentService],
})
export class DuplicatesModule {}
