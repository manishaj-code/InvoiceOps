// Picks a report, checks the role and filters, and renders it. Every export
// leaves an audit row.
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { skipTake } from '../common/http/pagination';
import { CAPABILITIES, Capability } from '../common/permissions';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { BANK_REPORTS } from './definitions/bank-reports';
import { INVOICE_REPORTS } from './definitions/invoice-reports';
import { SETTLEMENT_REPORTS } from './definitions/settlement-reports';
import type { ReportFormat, ReportQueryDto } from './dto/report-query.dto';
import { toCsv, toXlsx, totalsOf } from './report-output';
import { FILTER_NAMES, ReportDefinition, ReportFilters } from './report.types';

const REPORTS: ReadonlyMap<string, ReportDefinition> = new Map(
  [...INVOICE_REPORTS, ...SETTLEMENT_REPORTS, ...BANK_REPORTS].map((report) => [
    report.type,
    report,
  ]),
);

const MIME: Record<Exclude<ReportFormat, 'json'>, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

@Injectable()
export class ReportService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
  ) {}

  /** The reports this user may open, with the filters each understands. */
  catalog(user: AuthUser) {
    return [...REPORTS.values()]
      .filter((report) => this.may(user, report.capability))
      .map((report) => ({
        type: report.type,
        title: report.title,
        dateLabel: report.dateLabel,
        filters: report.filters,
        statuses: report.statuses ?? [],
        paymentStatuses: report.paymentStatuses ?? [],
      }));
  }

  async preview(user: AuthUser, type: string, query: ReportQueryDto) {
    const { report, columns, rows } = await this.run(user, type, query);
    const { skip, take } = skipTake(query);
    return {
      data: {
        type: report.type,
        title: report.title,
        columns: columns.map(({ key, label, type }) => ({ key, label, type })),
        rows: rows.slice(skip, skip + take),
        // Over every row, not just this page.
        totals: totalsOf(columns, rows),
      },
      meta: { page: query.page, pageSize: query.pageSize, total: rows.length },
    };
  }

  async export(
    user: AuthUser,
    type: string,
    format: Exclude<ReportFormat, 'json'>,
    query: ReportQueryDto,
    context: RequestContext,
  ) {
    if (!this.may(user, 'report.export')) {
      throw new AppException('FORBIDDEN', 'Your role cannot export reports');
    }
    const { report, columns, rows, filters } = await this.run(
      user,
      type,
      query,
    );
    const content =
      format === 'csv'
        ? toCsv(columns, rows)
        : await toXlsx(report.title, columns, rows);
    await this.audit.log({
      organizationId: user.organizationId,
      actorId: user.userId,
      action: 'report.export',
      entityType: 'Report',
      entityId: report.type,
      after: { format, filters: { ...filters }, rows: rows.length },
      correlationId: context.requestId,
      ip: context.ip,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    return {
      content,
      mimeType: MIME[format],
      fileName: `${report.type}-report-${stamp}.${format}`,
    };
  }

  private async run(user: AuthUser, type: string, query: ReportQueryDto) {
    const report = REPORTS.get(type);
    if (!report) throw new AppException('NOT_FOUND', 'Report not found');
    if (!this.may(user, report.capability)) {
      throw new AppException('FORBIDDEN', 'Your role cannot open this report');
    }
    const filters = this.filters(report, query);
    const rows = await report.load(
      this.tenant.forOrg(user.organizationId),
      filters,
    );
    const seesPayments = this.may(user, 'payment.view');
    const columns = report.columns.filter(
      (column) => seesPayments || !column.paymentData,
    );
    const hidden = report.columns.filter((column) => !columns.includes(column));
    for (const row of hidden.length ? rows : []) {
      for (const column of hidden) delete row[column.key];
    }
    return { report, columns, rows, filters };
  }

  /** A filter a report does not understand is refused, never ignored. */
  private filters(
    report: ReportDefinition,
    query: ReportQueryDto,
  ): ReportFilters {
    const filters: ReportFilters = {};
    for (const name of FILTER_NAMES) {
      const value = query[name];
      if (!value) continue;
      if (!report.filters.includes(name)) {
        throw new AppException(
          'VALIDATION_FAILED',
          `The ${report.type} report has no ${name} filter`,
        );
      }
      filters[name] = value;
    }
    const allowed = [
      ['status', report.statuses],
      ['paymentStatus', report.paymentStatuses],
    ] as const;
    for (const [name, values] of allowed) {
      const value = filters[name];
      if (value && !values?.includes(value)) {
        throw new AppException(
          'VALIDATION_FAILED',
          `${name} must be one of: ${values?.join(', ')}`,
        );
      }
    }
    if (filters.from && filters.to && filters.from > filters.to) {
      throw new AppException('VALIDATION_FAILED', 'from must not be after to');
    }
    return filters;
  }

  private may(user: AuthUser, capability: Capability): boolean {
    return CAPABILITIES[capability].some((role) => role === user.role);
  }
}
