// Renders the workbook for a set of invoices and leaves an audit row.
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import type { RequestContext } from '../common/http/request-context';
import { AssistantResultsService } from './assistant-results.service';
import { buildAssistantWorkbook } from './export/workbook';

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Injectable()
export class AssistantExportService {
  constructor(
    private readonly results: AssistantResultsService,
    private readonly audit: AuditService,
  ) {}

  async export(
    user: AuthUser,
    invoiceIds: string[],
    statementId: string | undefined,
    context: RequestContext,
  ) {
    const results = await this.results.load(user, invoiceIds, statementId, {
      allDebits: true,
    });
    const now = new Date();
    const content = await buildAssistantWorkbook(results, now);
    await this.audit.log({
      organizationId: user.organizationId,
      actorId: user.userId,
      action: 'assistant.export',
      entityType: 'AssistantRun',
      after: {
        invoiceIds,
        statementId: statementId ?? null,
        reconciled: results.reconciliation.available,
      },
      correlationId: context.requestId,
      ip: context.ip,
    });
    return {
      content,
      mimeType: XLSX_MIME,
      fileName: `invoiceops-assistant-${now.toISOString().slice(0, 10)}.xlsx`,
    };
  }
}
