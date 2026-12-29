import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { ReconciliationModule } from '../reconciliation/reconciliation.module';
import { InvestigatorDataService } from './investigator-data.service';
import { InvestigatorController } from './investigator.controller';
import { InvestigatorService } from './investigator.service';

@Module({
  imports: [PaymentsModule, ReconciliationModule],
  controllers: [InvestigatorController],
  providers: [InvestigatorService, InvestigatorDataService],
})
export class InvestigatorModule {}
