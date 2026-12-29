// Starts an assistant run: stores and queues the invoices through the normal
// upload path, and imports the statement when its columns can be read with no
// human choice. Nothing is reconciled or confirmed here.
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import type { Env } from '../common/config/env';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { CAPABILITIES } from '../common/permissions';
import { InvoiceUploadService } from '../invoices/upload/invoice-upload.service';
import type { UploadCandidate } from '../invoices/upload/file-validation';
import {
  StatementImportService,
  StatementUpload,
} from '../reconciliation/statement-import.service';
import {
  AssistantRunResult,
  STATEMENT_MISSING_MESSAGE,
  StatementOutcome,
} from './assistant.types';

const UNSUPPORTED_STATEMENT =
  'Only CSV bank statements are supported for now. Export the statement as CSV and upload it again, or reconcile manually.';
const NEEDS_MAPPING =
  'The statement columns could not be identified with confidence. Import it in Reconciliation, where you can choose the columns.';

@Injectable()
export class AssistantRunService {
  constructor(
    private readonly uploads: InvoiceUploadService,
    private readonly imports: StatementImportService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async start(
    user: AuthUser,
    invoices: UploadCandidate[],
    statement: StatementUpload | undefined,
    context: RequestContext,
  ): Promise<AssistantRunResult> {
    const maxInvoices = this.config.get('ASSISTANT_MAX_INVOICES', {
      infer: true,
    });
    if (invoices.length > maxInvoices) {
      throw new AppException(
        'VALIDATION_FAILED',
        `Up to ${maxInvoices} invoices can be processed in one run`,
      );
    }
    if (invoices.length === 0 && !statement) {
      throw new AppException('VALIDATION_FAILED', 'Choose at least one file');
    }
    // Refused before anything is stored, so a run never half-starts on a role.
    if (
      statement &&
      !CAPABILITIES['bank.import'].some((r) => r === user.role)
    ) {
      throw new AppException(
        'FORBIDDEN',
        'Your role cannot import a bank statement',
      );
    }
    // A statement may come alone, added to a chat that already has its invoices.
    const results = invoices.length
      ? await this.uploads.upload(user, invoices, context)
      : [];
    const outcome = await this.importStatement(user, statement, context);
    const invoiceIds = results.flatMap((result) =>
      result.invoiceId ? [result.invoiceId] : [],
    );

    await this.audit.log({
      organizationId: user.organizationId,
      actorId: user.userId,
      action: 'assistant.run',
      entityType: 'AssistantRun',
      entityId: randomUUID(),
      after: {
        invoiceIds,
        rejectedFiles: results.length - invoiceIds.length,
        statement: { status: outcome.status, id: outcome.statementId },
      },
      correlationId: context.requestId,
      ip: context.ip,
    });
    return { invoices: results, invoiceIds, statement: outcome };
  }

  private async importStatement(
    user: AuthUser,
    file: StatementUpload | undefined,
    context: RequestContext,
  ): Promise<StatementOutcome> {
    if (!file) {
      return {
        status: 'NOT_PROVIDED',
        statementId: null,
        message: STATEMENT_MISSING_MESSAGE,
      };
    }
    const fileName = file.originalName;
    try {
      const preview = await this.imports.preview(user, file, {});
      if (preview.alreadyImportedStatementId) {
        return {
          status: 'ALREADY_IMPORTED',
          statementId: preview.alreadyImportedStatementId,
          fileName: preview.fileName,
        };
      }
      // Never guess: an incomplete or imperfect reading goes to the wizard.
      if (!preview.validRows || preview.errorCount) {
        return {
          status: 'NEEDS_MAPPING',
          statementId: null,
          fileName: preview.fileName,
          code: 'VALIDATION_FAILED',
          message: NEEDS_MAPPING,
        };
      }
      const imported = await this.imports.import(
        user,
        file,
        { columnMapping: JSON.stringify(preview.suggestedMapping) },
        context,
      );
      return {
        status: 'IMPORTED',
        statementId: imported.id,
        fileName: imported.fileName,
      };
    } catch (error) {
      if (!(error instanceof AppException)) throw error;
      return this.refusal(fileName, error);
    }
  }

  private refusal(fileName: string, error: AppException): StatementOutcome {
    const held = (error.details as { statementId?: string } | undefined)
      ?.statementId;
    // Two requests with the same file: the second reuses the first's import.
    if (error.code === 'IMPORT_DUPLICATE_FILE' && held) {
      return { status: 'ALREADY_IMPORTED', statementId: held, fileName };
    }
    return {
      status: 'REJECTED',
      statementId: null,
      fileName,
      code: error.code,
      message:
        error.code === 'UNSUPPORTED_MEDIA_TYPE'
          ? UNSUPPORTED_STATEMENT
          : error.message,
    };
  }
}
