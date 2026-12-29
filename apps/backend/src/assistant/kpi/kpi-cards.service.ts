// Turns a KPI question into one card: resolves the period, vendor, currency and scope, checks
// every id against the organization, and states the filters and availability with the figures.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppException } from '../../common/exceptions/app.exception';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import type { ChatCard } from '../chat/cards';
import { LISTABLE } from './kpi-detail';
import { KPI_QUESTIONS } from './kpi-rules';
import type { KpiAvailability, KpiCard, KpiQuery } from './kpi.types';
import type { KpiFilter } from './kpi-filter';
import { FigureBody, KpiFigures } from './kpi-figures';
import { KpiSettlementService } from './kpi-settlement.service';
import { resolvePeriod } from './period';
import {
  assertOwnedInvoices,
  findVendors,
  MAX_VENDOR_CHOICES,
} from '../search/lookups';

const TITLES: Record<KpiQuery['intent'], string> = {
  kpi_match_rate: 'Match rate',
  kpi_overdue: 'Overdue invoices',
  kpi_outstanding: 'Outstanding balance',
  kpi_top_vendors: 'Top vendors',
  kpi_invoice_totals: 'Invoice totals',
  kpi_paid: 'Total paid',
  kpi_pending_reconciliation: 'Pending reconciliation',
  kpi_expenses_by_vendor: 'Expenses by vendor',
  kpi_monthly_invoices: 'Monthly invoice volume',
  kpi_monthly_payments: 'Monthly payments',
  kpi_compare: 'Period comparison',
};

const PERIOD_APPLIES_TO: Record<KpiQuery['intent'], string> = {
  kpi_match_rate: 'Bank transaction date',
  kpi_overdue: 'Due date',
  kpi_outstanding: 'Due date',
  kpi_top_vendors: 'Invoice date',
  kpi_invoice_totals: 'Invoice date',
  kpi_paid: 'Payment date',
  kpi_pending_reconciliation: 'Bank transaction date',
  kpi_expenses_by_vendor: 'Invoice date',
  kpi_monthly_invoices: 'Invoice date',
  kpi_monthly_payments: 'Payment date',
  kpi_compare: 'Invoice date',
};

/** Figures read from bank rows: scoped by statement, unavailable without one. */
const FROM_BANK: KpiQuery['intent'][] = [
  'kpi_match_rate',
  'kpi_pending_reconciliation',
];

const NO_RECORDS = 'No records match this scope, period and filters.';

const text = (
  message: string,
  tone: 'info' | 'warning' = 'info',
): ChatCard => ({ type: 'text', text: message, tone });

const spoken = (period: string) =>
  /^\d{4}$/.test(period) ? `in ${period}` : period.replace(/_/g, ' ');

export interface KpiContext {
  invoiceIds: string[];
  statementId?: string;
}

@Injectable()
export class KpiCardsService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly figures: KpiFigures,
    private readonly settlement: KpiSettlementService,
  ) {}

  async answer(
    user: AuthUser,
    query: KpiQuery,
    context: KpiContext,
    today: Date = new Date(),
  ): Promise<ChatCard[]> {
    const organizationId = user.organizationId;
    const current = query.scope === 'current_upload';
    const fromBank = FROM_BANK.includes(query.intent);

    if (query.intent === 'kpi_compare' && !(query.period && query.compareTo)) {
      return [
        {
          type: 'clarification',
          question: 'Which two periods should I compare?',
          choices: [KPI_QUESTIONS.kpi_compare],
        },
      ];
    }
    if (current && fromBank && !context.statementId) {
      return [
        text('This upload has no bank statement, so it has no bank figures.'),
      ];
    }
    if (current && !fromBank && context.invoiceIds.length === 0) {
      return [text('Nothing has been uploaded in this chat yet.')];
    }

    let vendor: { id: string; name: string } | undefined;
    if (query.vendor) {
      const found = await findVendors(
        this.tenant,
        organizationId,
        query.vendor,
      );
      if (found.length === 0) {
        return [text(`I found no vendor matching "${query.vendor}".`)];
      }
      if (found.length > 1) return [this.whichVendor(query, found)];
      vendor = found[0];
    }

    const statement =
      current && fromBank
        ? await this.statement(organizationId, context.statementId!)
        : null;
    if (current && !fromBank) {
      await assertOwnedInvoices(
        this.tenant,
        organizationId,
        context.invoiceIds,
      );
    }

    const window = resolvePeriod(query.period ?? 'all_time', today);
    const filter: KpiFilter = {
      window,
      vendorId: vendor?.id,
      currency: query.currency,
      invoiceIds: current && !fromBank ? context.invoiceIds : undefined,
      statementId: statement?.id,
      today,
    };
    const body = await this.figures.build(organizationId, query, filter);
    // A total or a count is answered by the figures alone; records only when asked for.
    if (!(query.detail === 'records' && LISTABLE.includes(query.intent))) {
      body.records = [];
      body.moreRecords = 0;
    }
    if (statement && query.intent === 'kpi_match_rate') {
      body.notes.push(
        `Rows skipped when this statement was imported: ${statement.skippedRows}.`,
      );
    }
    const availability = await this.availability(organizationId, query, body);

    const card: KpiCard = {
      type: 'kpi',
      query: { ...query, ...(vendor && { vendor: vendor.name }) },
      title:
        query.intent === 'kpi_compare'
          ? `${query.measure === 'paid' ? 'Payments' : 'Expenses'} compared`
          : TITLES[query.intent],
      scope: current ? 'current_upload' : 'organization',
      periodLabel: window.label,
      filters: this.filters(query, vendor?.name, today),
      rate: null,
      changes: [],
      statementId: statement?.id ?? null,
      asOf: today.toISOString(),
      ...body,
      ...availability,
    };
    return [card];
  }

  /** Keeps a real zero apart from "no matching records" and from "cannot be known". */
  private async availability(
    organizationId: string,
    query: KpiQuery,
    body: FigureBody,
  ): Promise<{ availability: KpiAvailability; message: string | null }> {
    const empty = body.rate
      ? body.rate.denominator === 0
      : body.figures.length === 0;
    if (!empty) return { availability: 'available', message: null };
    if (
      FROM_BANK.includes(query.intent) &&
      !(await this.settlement.hasStatement(organizationId))
    ) {
      return {
        availability: 'unavailable',
        message:
          'No bank statement has been imported, so this cannot be worked out.',
      };
    }
    return { availability: 'no_records', message: NO_RECORDS };
  }

  private filters(
    query: KpiQuery,
    vendor: string | undefined,
    today: Date,
  ): KpiCard['filters'] {
    const appliesTo =
      query.intent === 'kpi_compare' && query.measure === 'paid'
        ? 'Payment date'
        : PERIOD_APPLIES_TO[query.intent];
    const balance =
      query.intent === 'kpi_overdue'
        ? 'Reporting date (UTC)'
        : query.intent === 'kpi_outstanding'
          ? 'Balances as of (UTC)'
          : null;
    return [
      { label: 'Period applies to', value: appliesTo },
      ...(vendor ? [{ label: 'Vendor', value: vendor }] : []),
      ...(query.currency ? [{ label: 'Currency', value: query.currency }] : []),
      ...(balance
        ? [{ label: balance, value: today.toISOString().slice(0, 10) }]
        : []),
    ];
  }

  private whichVendor(query: KpiQuery, vendors: { name: string }[]): ChatCard {
    const currency = query.currency ? ` in ${query.currency}` : '';
    const base =
      query.intent === 'kpi_compare'
        ? `Compare ${query.measure === 'paid' ? 'payments' : 'expenses'} ${spoken(query.period!)} with ${spoken(query.compareTo!)}${currency}`
        : `${KPI_QUESTIONS[query.intent].replace('?', '')}${
            query.period ? ` ${spoken(query.period)}` : ''
          }${currency}`;
    return {
      type: 'clarification',
      question: `More than one vendor matches "${query.vendor}". Which one do you mean?`,
      choices: vendors
        .slice(0, MAX_VENDOR_CHOICES)
        .map((vendor) => `${base} for ${vendor.name}`),
    };
  }

  private async statement(organizationId: string, id: string) {
    const statement = await this.tenant
      .forOrg(organizationId)
      .bankStatement.findFirst({
        where: { id },
        select: { id: true, skippedRows: true },
      });
    if (!statement) {
      throw new AppException('NOT_FOUND', 'Bank statement not found');
    }
    return statement;
  }
}
