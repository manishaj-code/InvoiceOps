import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { ExtractionModule } from '../extraction/extraction.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { ReconciliationModule } from '../reconciliation/reconciliation.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { DuplicateReviewModule } from '../duplicates/duplicate-review.module';
import { PaymentsModule } from '../payments/payments.module';
import { ActionSigner } from './actions/action-signer';
import { AssistantActionsService } from './actions/assistant-actions.service';
import { ReconActionsService } from './recon/recon-actions.service';
import { ReconActionBuilder } from './recon/recon-action-builder';
import { ActionAuditService } from './actions/action-audit.service';
import { ReconCardsService } from './recon/recon-cards.service';
import { ReconDataService } from './recon/recon-data.service';
import { InvoicePositions } from './recon/invoice-position';
import { InvoiceStates } from './recon/invoice-states';
import { MatchActions } from './recon/match-actions';
import { MoneyActions } from './recon/money-actions';
import { ReconcileCardsService } from './recon/reconcile-cards.service';
import { ReconcileLookup } from './recon/reconcile-lookup.service';
import { AssistantActionsController } from './assistant-actions.controller';
import { AssistantChatController } from './assistant-chat.controller';
import { InvoiceCardsService } from './chat/invoice-cards.service';
import { AssistantExportService } from './assistant-export.service';
import { AssistantResultsService } from './assistant-results.service';
import { AssistantRunService } from './assistant-run.service';
import { assistantUploadOptions } from './assistant.config';
import { AssistantController } from './assistant.controller';
import { ChatService } from './chat/chat.service';
import { KpiCardsService } from './kpi/kpi-cards.service';
import { KpiService } from './kpi/kpi.service';
import { KpiSettlementService } from './kpi/kpi-settlement.service';
import { KpiFigures } from './kpi/kpi-figures';
import { InvoiceSearchService } from './search/invoice-search.service';
import { InvoiceDetailService } from './detail/invoice-detail.service';
import { BankSearchService } from './bank/bank-search.service';
import { BankRecordsService } from './bank/bank-records.service';
import { ModelInterpreter } from './chat/interpreter/model-interpreter';
import { InterpreterService } from './chat/interpreter/interpreter.service';
import { HistoryService } from './history/history.service';

@Module({
  imports: [
    InvoicesModule,
    ReconciliationModule,
    ExtractionModule,
    ApprovalsModule,
    DuplicateReviewModule,
    PaymentsModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: assistantUploadOptions,
    }),
  ],
  controllers: [
    AssistantController,
    AssistantChatController,
    AssistantActionsController,
  ],
  providers: [
    HistoryService,
    InvoiceCardsService,
    InvoiceDetailService,
    AssistantActionsService,
    ActionSigner,
    ReconDataService,
    ReconCardsService,
    ReconActionsService,
    ReconActionBuilder,
    MatchActions,
    MoneyActions,
    InvoicePositions,
    InvoiceStates,
    ReconcileCardsService,
    ReconcileLookup,
    ActionAuditService,
    AssistantRunService,
    AssistantResultsService,
    AssistantExportService,
    ChatService,
    KpiService,
    KpiSettlementService,
    KpiFigures,
    KpiCardsService,
    InvoiceSearchService,
    BankSearchService,
    BankRecordsService,
    InterpreterService,
    ModelInterpreter,
  ],
})
export class AssistantModule {}
