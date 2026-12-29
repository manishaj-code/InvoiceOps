// What each figure is made of: its definition, notes, numbers and the records behind them.
import { Injectable } from '@nestjs/common';
import { ApprovalStatus } from '@prisma/client';
import { Money } from '../../common/money/money';
import { GLOSSARY } from '../chat/glossary';
import { approvalLabel, figure, KpiFilter, listed } from './kpi-filter';
import {
  comparePeriods,
  monthRows,
  recentMonths,
  type PeriodSide,
} from './kpi-series';
import { ExpenseGroup, KpiService } from './kpi.service';
import {
  allocationRecord,
  KpiSettlementService,
  paidTotals,
  paymentEntries,
} from './kpi-settlement.service';
import type { KpiCard, KpiFigure, KpiQuery } from './kpi.types';
import { resolvePeriod } from './period';

export type FigureBody = Pick<
  KpiCard,
  'definition' | 'notes' | 'figures' | 'records' | 'moreRecords' | 'source'
> &
  Partial<Pick<KpiCard, 'rate' | 'changes' | 'periodLabel'>>;

const PER_CURRENCY =
  'Amounts are shown separately for each currency and are never converted or added together.';
const EXPENSES =
  'Expenses are invoice totals by invoice date, excluding rejected and void invoices. Approved invoices are shown apart from those not yet approved.';
const PAID =
  'Paid is what recorded payments applied to invoices, by payment date. Void payments and reversed allocations are left out.';

/**
 * Of what is outstanding, how much is overdue and how much is not yet due, per currency.
 * Both come from the same invoices and the same balances, so they add up to the total.
 */
function dueBreakdown(
  outstanding: KpiFigure[],
  overdue: KpiFigure[],
): KpiFigure[] {
  return outstanding.flatMap((total) => {
    const late = overdue.find((item) => item.currency === total.currency);
    const lateAmount = Money.parse(late?.amount ?? '0');
    const lateCount = late?.count ?? 0;
    return [
      figure('Overdue', total.currency, lateAmount.toString(), lateCount),
      figure(
        'Not yet due',
        total.currency,
        Money.parse(total.amount ?? '0')
          .sub(lateAmount)
          .toString(),
        (total.count ?? 0) - lateCount,
      ),
    ];
  });
}

const incomplete = (count: number): string[] =>
  count > 0 ? [`Not included above, no total or currency yet: ${count}.`] : [];

@Injectable()
export class KpiFigures {
  constructor(
    private readonly invoices: KpiService,
    private readonly settlement: KpiSettlementService,
  ) {}

  async build(
    organizationId: string,
    query: KpiQuery,
    filter: KpiFilter,
  ): Promise<FigureBody> {
    switch (query.intent) {
      case 'kpi_match_rate':
        return {
          definition: GLOSSARY.match_rate.definition,
          notes: [
            ...GLOSSARY.match_rate.notes,
            'This counts money-out bank rows, not invoices.',
          ],
          figures: [],
          source: 'reconciliation',
          ...(await this.settlement.matchRate(organizationId, filter)),
        };
      case 'kpi_pending_reconciliation':
        return {
          definition:
            'The part of money-out bank rows that no confirmed match covers.',
          notes: [
            'A bank row is not a payment of an invoice until a match is confirmed.',
            PER_CURRENCY,
          ],
          source: 'reconciliation',
          ...(await this.settlement.pending(organizationId, filter)),
        };
      case 'kpi_overdue':
      case 'kpi_outstanding': {
        const overdue = query.intent === 'kpi_overdue';
        const own = await this.invoices.payable(
          organizationId,
          filter,
          overdue,
        );
        // "How much is outstanding?" also says how much of it is already overdue.
        const split =
          !overdue && query.detail !== 'records'
            ? await this.invoices.payable(organizationId, filter, true)
            : null;
        return {
          definition: overdue
            ? GLOSSARY.overdue.definition
            : 'What is still to be paid on approved invoices: the total less payments allocated and adjustments.',
          notes: [
            ...(overdue ? GLOSSARY.overdue.notes : [GLOSSARY.overdue.notes[1]]),
            ...(filter.window.from && !overdue
              ? ['Invoices without a due date are left out of a period.']
              : []),
          ],
          source: 'report_outstanding',
          ...own,
          ...(split && {
            figures: [
              ...own.figures,
              ...dueBreakdown(own.figures, split.figures),
            ],
          }),
        };
      }
      case 'kpi_top_vendors':
        return {
          definition:
            'Vendors ranked by the total of their approved invoices, separately in each currency.',
          notes: ['Invoices that are not yet approved are not counted.'],
          source: 'vendors',
          ...(await this.invoices.topVendors(organizationId, filter)),
        };
      case 'kpi_invoice_totals': {
        const data = await this.invoices.expenses(organizationId, filter);
        return {
          definition:
            'Number and total value of invoices, excluding rejected and void ones. Approved invoices are shown apart from those not yet approved.',
          notes: [PER_CURRENCY, ...incomplete(data.withoutTotal)],
          figures: this.byApproval(data.groups),
          records: data.records,
          moreRecords: data.moreRecords,
          source: 'invoices',
        };
      }
      case 'kpi_expenses_by_vendor': {
        const data = await this.invoices.expenses(organizationId, filter);
        return {
          definition: EXPENSES,
          notes: [PER_CURRENCY, ...incomplete(data.withoutTotal)],
          figures: await this.invoices.expensesByVendor(
            organizationId,
            data.groups,
          ),
          records: data.records,
          moreRecords: data.moreRecords,
          source: 'vendors',
        };
      }
      case 'kpi_paid': {
        const rows = await this.settlement.paidAllocations(
          organizationId,
          filter,
        );
        return {
          definition: PAID,
          notes: [PER_CURRENCY],
          figures: paidTotals(rows).map((total) =>
            figure(
              'Paid',
              total.currency,
              total.amount.toString(),
              total.count,
              'payment',
            ),
          ),
          ...listed(rows, allocationRecord),
          source: 'payments',
        };
      }
      case 'kpi_monthly_invoices':
      case 'kpi_monthly_payments':
        return this.monthly(organizationId, query, filter);
      case 'kpi_compare':
        return this.compare(organizationId, query, filter);
    }
  }

  private async monthly(
    organizationId: string,
    query: KpiQuery,
    filter: KpiFilter,
  ): Promise<FigureBody> {
    const window = filter.window.from
      ? filter.window
      : recentMonths(filter.today);
    const scoped = { ...filter, window };

    if (query.intent === 'kpi_monthly_payments') {
      const rows = await this.settlement.paidAllocations(
        organizationId,
        scoped,
      );
      return {
        periodLabel: window.label,
        definition: PAID,
        notes: [PER_CURRENCY],
        figures: monthRows(
          paymentEntries(rows),
          window,
          filter.today,
          'payment',
        ),
        ...listed(rows, allocationRecord),
        source: 'payments',
      };
    }

    const data = await this.invoices.expenses(organizationId, scoped);
    return {
      periodLabel: window.label,
      definition: EXPENSES,
      notes: [
        PER_CURRENCY,
        'Invoices without an invoice date belong to no month and are left out.',
        ...incomplete(data.withoutTotal),
      ],
      figures: monthRows(
        data.groups.flatMap((group) =>
          group.invoiceDate
            ? [
                {
                  date: group.invoiceDate,
                  currency: group.currency,
                  kind: approvalLabel(group.approvalStatus),
                  count: group.count,
                  amount: group.amount,
                },
              ]
            : [],
        ),
        window,
        filter.today,
        'invoice',
      ),
      records: data.records,
      moreRecords: data.moreRecords,
      source: 'invoices',
    };
  }

  private async compare(
    organizationId: string,
    query: KpiQuery,
    filter: KpiFilter,
  ): Promise<FigureBody> {
    const paid = query.measure === 'paid';
    const earlier = {
      ...filter,
      window: resolvePeriod(query.compareTo!, filter.today),
    };
    const sides = await Promise.all(
      [filter, earlier].map(async (side) => {
        if (paid) {
          const rows = await this.settlement.paidAllocations(
            organizationId,
            side,
          );
          return {
            label: side.window.label,
            parts: paidTotals(rows).map((total) => ({ ...total, kind: '' })),
            ...listed(rows, allocationRecord),
          };
        }
        const data = await this.invoices.expenses(organizationId, side);
        return {
          label: side.window.label,
          parts: data.groups.map((group) => ({
            currency: group.currency,
            kind: approvalLabel(group.approvalStatus),
            count: group.count,
            amount: group.amount,
          })),
          records: data.records,
          moreRecords: data.moreRecords,
        };
      }),
    );
    const [current, previous] = sides satisfies PeriodSide[];
    const running =
      filter.window.to! >= filter.today.toISOString().slice(0, 10);
    return {
      periodLabel: `${current.label} compared with ${previous.label}`,
      definition: paid ? PAID : EXPENSES,
      notes: [
        PER_CURRENCY,
        'The change is for the total of each currency; no percentage is given when the earlier total is zero.',
        ...(running
          ? [`${current.label.split(' (')[0]} is not over yet.`]
          : []),
      ],
      ...comparePeriods(current, previous, paid ? 'payment' : 'invoice'),
      // The records of the later period; the earlier one's can be asked for by itself.
      records: current.records,
      moreRecords: current.moreRecords,
      source: paid ? 'payments' : 'invoices',
    };
  }

  /** Invoice totals: approved first, then not yet approved, each per currency. */
  private byApproval(groups: ExpenseGroup[]) {
    const sums = new Map<
      string,
      { label: string; currency: string; amount: Money; count: number }
    >();
    for (const group of groups) {
      const label =
        group.approvalStatus === ApprovalStatus.APPROVED
          ? 'Approved'
          : 'Not yet approved';
      const key = `${label}|${group.currency}`;
      const sum = sums.get(key);
      sums.set(key, {
        label,
        currency: group.currency,
        amount: sum ? sum.amount.add(group.amount) : group.amount,
        count: (sum?.count ?? 0) + group.count,
      });
    }
    return [...sums.values()]
      .sort(
        (a, b) =>
          a.label.localeCompare(b.label) ||
          a.currency.localeCompare(b.currency),
      )
      .map((sum) =>
        figure(sum.label, sum.currency, sum.amount.toString(), sum.count),
      );
  }
}
