import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApprovalsModule } from './approvals/approvals.module';
import { AssistantModule } from './assistant/assistant.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { RolesGuard } from './common/auth/roles.guard';
import { validateEnv } from './common/config/env';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { DashboardModule } from './dashboard/dashboard.module';
import { DuplicateReviewModule } from './duplicates/duplicate-review.module';
import { DuplicatesModule } from './duplicates/duplicates.module';
import { EmailIntakeModule } from './email-intake/email-intake.module';
import { ExtractionModule } from './extraction/extraction.module';
import { HealthModule } from './health/health.module';
import { CorrectionsModule } from './invoices/corrections/corrections.module';
import { InvestigatorModule } from './investigator/investigator.module';
import { InvoicesModule } from './invoices/invoices.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReconciliationModule } from './reconciliation/reconciliation.module';
import { ReportsModule } from './reports/reports.module';
import { StorageModule } from './storage/storage.module';
import { UsersModule } from './users/users.module';
import { ValidationModule } from './validation/validation.module';
import { VendorsModule } from './vendors/vendors.module';
import { WorklistModule } from './worklist/worklist.module';

const RATE_LIMIT = { ttl: 60_000, limit: 300 };

@Module({
  imports: [
    // Backend may be started from the repo root or from apps/backend.
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([RATE_LIMIT]),
    PrismaModule,
    HealthModule,
    AuthModule,
    OrganizationsModule,
    EmailIntakeModule,
    UsersModule,
    InvoicesModule,
    CorrectionsModule,
    VendorsModule,
    ExtractionModule,
    ValidationModule,
    DuplicatesModule,
    DuplicateReviewModule,
    PaymentsModule,
    ReconciliationModule,
    InvestigatorModule,
    ApprovalsModule,
    ReportsModule,
    AssistantModule,
    DashboardModule,
    WorklistModule,
    AuditModule,
    StorageModule,
  ],
  // Order matters: rate limit, then authentication, then role check.
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(requestIdMiddleware).forRoutes('*path');
  }
}
