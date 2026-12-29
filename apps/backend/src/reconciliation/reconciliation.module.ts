import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { CandidateQueryService } from './candidate-query.service';
import { ManualTransactionService } from './manual-transaction.service';
import { MatchDecisionService } from './match-decision.service';
import { MatchDismissalService } from './match-dismissal.service';
import { MatchingRunService } from './matching-run.service';
import { ReconciliationQueryService } from './reconciliation-query.service';
import { ReconciliationController } from './reconciliation.controller';
import { StatementDeletionService } from './statement-deletion.service';
import { StatementImportService } from './statement-import.service';
import { TransactionPaymentService } from './transaction-payment.service';

@Module({
  imports: [PaymentsModule],
  controllers: [ReconciliationController],
  providers: [
    StatementImportService,
    StatementDeletionService,
    ManualTransactionService,
    MatchingRunService,
    MatchDecisionService,
    MatchDismissalService,
    TransactionPaymentService,
    ReconciliationQueryService,
    CandidateQueryService,
  ],
  exports: [
    StatementImportService,
    MatchingRunService,
    MatchDecisionService,
    MatchDismissalService,
    TransactionPaymentService,
  ],
})
export class ReconciliationModule {}
