import { Injectable } from '@nestjs/common';
import { DuplicateService } from '../../duplicates/duplicate.service';
import {
  RunContext,
  ValidationService,
} from '../../validation/validation.service';

@Injectable()
export class InvoiceChecksService {
  constructor(
    private readonly duplicates: DuplicateService,
    private readonly validation: ValidationService,
  ) {}

  async run(organizationId: string, invoiceId: string, context: RunContext) {
    await this.duplicates.detect(organizationId, invoiceId, context);
    await this.validation.run(organizationId, invoiceId, context);
  }
}
