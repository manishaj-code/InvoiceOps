import { describe, expect, it } from 'vitest';
import type { DashboardFilterValues, DashboardSummary, DashboardTrends } from '@/types/dashboard';
import { activePreset, presetRange } from './date-range';
import { NO_FILTERS, parseDashboardFilters, toDashboardSearch } from './filter-params';
import { invoicesHref } from './links';
import { needsActionItems } from './needs-action';

const VENDOR = '3f1c2a54-5b7e-4c1a-9d3e-2b8f6a7c9d10';
const with_ = (patch: Partial<DashboardFilterValues>): DashboardFilterValues => ({
  ...NO_FILTERS,
  ...patch,
});

describe('date presets', () => {
  const today = new Date(2026, 10, 18); // 18 Nov 2026

  it.each([
    ['ALL', '', ''],
    ['LAST_30', '2026-10-20', '2026-11-18'],
    ['THIS_MONTH', '2026-11-01', '2026-11-30'],
    ['LAST_QUARTER', '2026-07-01', '2026-09-30'],
    ['THIS_YEAR', '2026-01-01', '2026-12-31'],
  ] as const)('%s fills from and to', (preset, from, to) => {
    expect(presetRange(preset, today)).toEqual({ from, to });
  });

  it('puts the quarter before January in the previous year', () => {
    expect(presetRange('LAST_QUARTER', new Date(2027, 1, 10))).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    });
  });

  it('recognises a preset and any other range as custom', () => {
    expect(activePreset({ from: '2026-11-01', to: '2026-11-30' }, today)).toBe('THIS_MONTH');
    expect(activePreset({ from: '', to: '' }, today)).toBe('ALL');
    expect(activePreset({ from: '2026-11-02', to: '2026-11-30' }, today)).toBe('CUSTOM');
  });
});

describe('dashboard filters in the URL', () => {
  it('round-trips every filter', () => {
    const filters = with_({
      from: '2026-01-01',
      to: '2026-03-31',
      vendorId: VENDOR,
      approvalStatus: 'APPROVED',
      paymentStatus: 'PAID',
    });
    expect(parseDashboardFilters(toDashboardSearch(filters))).toEqual(filters);
  });

  it('ignores invalid values and drops a reversed range', () => {
    const parsed = parseDashboardFilters(
      new URLSearchParams('vendorId=nope&approvalStatus=MAYBE&from=2026-05-01&to=2026-01-01'),
    );
    expect(parsed).toEqual(with_({ from: '2026-05-01' }));
  });

  it('leaves empty filters out of the URL', () => {
    expect(toDashboardSearch(NO_FILTERS).toString()).toBe('');
  });
});

describe('links from dashboard figures to the invoice list', () => {
  const params = (href: string | null) => new URL(href ?? '', 'http://x').searchParams;

  it('opens the plain list when nothing is filtered', () => {
    expect(invoicesHref(NO_FILTERS)).toBe('/invoices');
  });

  it('carries the dashboard filters and what the card adds', () => {
    const query = params(
      invoicesHref(with_({ vendorId: VENDOR, from: '2026-01-01' }), { displayStatus: 'FAILED' }),
    );
    expect(Object.fromEntries(query)).toEqual({
      displayStatus: 'FAILED',
      vendorId: VENDOR,
      from: '2026-01-01',
    });
  });

  it('gives no link when the card contradicts a filter', () => {
    expect(invoicesHref(with_({ approvalStatus: 'PENDING' }), { approvalStatus: 'APPROVED' })).toBeNull();
    expect(invoicesHref(with_({ approvalStatus: 'APPROVED' }), { approvalStatus: 'APPROVED' })).toBe(
      '/invoices?approvalStatus=APPROVED',
    );
  });
});

describe('needs-action cards', () => {
  const summary: DashboardSummary = {
    totalInvoices: 9,
    totalAmounts: [],
    pendingReview: 4,
    approved: 2,
    duplicates: 1,
    payments: null,
    reconciliationExceptions: null,
    includesDemoData: false,
  };
  const trends: DashboardTrends = {
    monthly: [],
    undatedInvoices: 0,
    statusDistribution: [{ status: 'FAILED', count: 2 }],
    vendors: [],
    payments: null,
    reconciliation: null,
  };
  const keys = (items: { key: string }[]) => items.map((item) => item.key);

  it('lists only the figures the API supplied', () => {
    expect(keys(needsActionItems(NO_FILTERS, summary, trends, undefined))).toEqual([
      'review',
      'failed',
      'duplicates',
    ]);
    expect(
      keys(
        needsActionItems(
          NO_FILTERS,
          { ...summary, reconciliationExceptions: 3 },
          trends,
          { approver: 5, accountant: null, total: 5 },
        ),
      ),
    ).toEqual(['approval', 'review', 'failed', 'duplicates', 'reconciliation']);
  });

  it('leaves out the cards of a part that has not loaded', () => {
    expect(keys(needsActionItems(NO_FILTERS, undefined, trends, undefined))).toEqual(['failed']);
    expect(keys(needsActionItems(NO_FILTERS, summary, undefined, undefined))).toEqual([
      'review',
      'duplicates',
    ]);
  });

  it('counts failed processing as zero when none is reported', () => {
    const items = needsActionItems(NO_FILTERS, summary, { ...trends, statusDistribution: [] }, undefined);
    expect(items.find((item) => item.key === 'failed')?.count).toBe(0);
  });

  it('links to a list that applies the dashboard filters, and not for duplicates', () => {
    const items = needsActionItems(with_({ vendorId: VENDOR }), summary, trends, undefined);
    expect(items.find((item) => item.key === 'failed')?.href).toBe(
      `/invoices?displayStatus=FAILED&vendorId=${VENDOR}`,
    );
    expect(items.find((item) => item.key === 'duplicates')?.href).toBeNull();
  });
});
