import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { DashboardSummary, DashboardTrends } from '@/types/dashboard';

const ACME = '3f1c2a54-5b7e-4c1a-9d3e-2b8f6a7c9d10';
const BHARAT = '8a2d7e61-0c4b-4f3a-8e5d-1c9b6a4f2e77';

const summary: DashboardSummary = {
  totalInvoices: 20,
  totalAmounts: [
    { currency: 'INR', amount: '1234.50' },
    { currency: 'USD', amount: '99.10' },
  ],
  pendingReview: 4,
  approved: 11,
  duplicates: 2,
  payments: {
    paid: { count: 5, amounts: [{ currency: 'USD', amount: '50.00' }] },
    unpaid: { count: 6, amounts: [] },
  },
  reconciliationExceptions: 5,
  includesDemoData: true,
};

const trends: DashboardTrends = {
  monthly: [
    {
      month: '2026-11',
      count: 3,
      amounts: [{ currency: 'USD', amount: '10.00' }],
    },
  ],
  undatedInvoices: 2,
  statusDistribution: [
    { status: 'NEEDS_REVIEW', count: 4 },
    { status: 'FAILED', count: 1 },
  ],
  vendors: [
    {
      vendorId: ACME,
      name: 'Acme',
      currency: 'USD',
      amount: '99.10',
      count: 1,
    },
    {
      vendorId: BHARAT,
      name: 'Bharat',
      currency: 'INR',
      amount: '1234.50',
      count: 1,
    },
  ],
  payments: [{ currency: 'USD', paid: '50.00', outstanding: '49.10' }],
  reconciliation: [{ state: 'UNMATCHED', count: 6 }],
};

const recentRow = {
  id: 'inv-1',
  invoiceNumber: 'INV-1042',
  vendor: { id: ACME, name: 'Acme' },
  invoiceDate: '2026-11-02',
  dueDate: null,
  currency: 'USD',
  totalAmount: '99.10',
  processingStatus: 'SUCCEEDED',
  reviewStatus: 'NEEDS_REVIEW',
  approvalStatus: 'PENDING',
  paymentStatus: 'UNPAID',
  displayStatus: 'NEEDS_REVIEW',
  fileName: 'inv-1042.pdf',
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 0, confirmed: 0, copies: 0 },
  isDemo: false,
  createdAt: '2026-11-03T09:00:00Z',
};

const api = (kpis = summary, series = trends, extra: Record<string, () => Response> = {}) =>
  stubApi({
    '/dashboard/summary': () => json(200, { data: kpis }),
    '/dashboard/trends': () => json(200, { data: series }),
    '/dashboard/filters': () =>
      json(200, {
        data: {
          vendors: [
            { id: ACME, name: 'Acme' },
            { id: BHARAT, name: 'Bharat' },
          ],
        },
      }),
    '/approvals/count': () => json(200, { data: { approver: 3, accountant: null, total: 3 } }),
    '/invoices': () =>
      json(200, {
        data: [recentRow],
        meta: { page: 1, pageSize: 5, total: 1 },
      }),
    ...extra,
  });

const chart = (name: string) => screen.getByRole('region', { name });
const kpis = () => within(screen.getByRole('list', { name: 'Key figures' }));
const actions = () => within(screen.getByRole('list', { name: 'Needs your action' }));
const figures = () => screen.findByRole('list', { name: 'Key figures' });
const queryOf = (link: HTMLElement) =>
  new URL(link.getAttribute('href') ?? '', 'http://x').searchParams;
const failure = (message: string) => () =>
  json(500, { error: { code: 'INTERNAL_ERROR', message } });

beforeAll(() => {
  // Recharts measures its container; jsdom has no layout.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(resetApp);

describe('dashboard', () => {
  it('shows each currency separately', async () => {
    api();
    renderApp('/', ['dashboard.view']);

    const list = await figures();
    expect(within(list).getByText('₹1,234.50')).toBeTruthy();
    expect(within(list).getByText('$99.10')).toBeTruthy();
    expect(screen.getAllByRole('region')).toHaveLength(6);
  });

  it('offers a chart as a table in one currency at a time', async () => {
    api();
    renderApp('/', ['dashboard.view']);
    await figures();

    fireEvent.click(within(chart('Amount by vendor')).getByRole('button', { name: 'Table' }));
    expect(within(chart('Amount by vendor')).getByRole('table').textContent).toContain(
      'Acme$99.10',
    );
    expect(within(chart('Amount by vendor')).queryByText('Bharat')).toBeNull();

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Currency for amount charts' })).getByRole(
        'button',
        { name: 'INR' },
      ),
    );
    expect(within(chart('Amount by vendor')).getByRole('table').textContent).toContain(
      'Bharat₹1,234.50',
    );
  });

  it('omits what the API withholds from an approver', async () => {
    api(
      { ...summary, payments: null, reconciliationExceptions: null },
      { ...trends, payments: null, reconciliation: null },
    );
    renderApp('/', ['dashboard.view'], 'APPROVER');

    expect(await screen.findByText('Approver view')).toBeTruthy();
    const list = await figures();
    expect(within(list).queryByText('Unpaid')).toBeNull();
    expect(screen.queryByText('Reconciliation exceptions')).toBeNull();
    expect(screen.getAllByRole('region')).toHaveLength(4);
  });

  it('sends the chosen filters to the API and keeps them in the URL', async () => {
    const fetchMock = api();
    const router = renderApp('/', ['dashboard.view']);
    fireEvent.click(await screen.findByRole('button', { name: 'Filters' }));
    await screen.findByRole('option', { name: 'Acme' });

    fireEvent.change(screen.getByLabelText('Vendor'), {
      target: { value: ACME },
    });

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([input]) => input as string);
      expect(urls.some((url) => url.endsWith(`/dashboard/summary?vendorId=${ACME}`))).toBe(true);
    });
    expect(router.state.location.search).toBe(`?vendorId=${ACME}`);
    expect(screen.getByRole('list', { name: 'Active filters' }).textContent).toContain(
      'Vendor: Acme',
    );
  });

  it('applies filters found in the URL on a reload', async () => {
    const fetchMock = api();
    renderApp(`/?from=2026-01-01&to=2026-03-31&vendorId=${ACME}`, ['dashboard.view']);
    await figures();

    const urls = fetchMock.mock.calls.map(([input]) => input as string);
    expect(
      urls.some((url) => url.includes('/dashboard/summary') && url.includes('from=2026-01-01')),
    ).toBe(true);
    expect(screen.getByLabelText('Vendor')).toHaveProperty('value', ACME);
    expect(screen.getByLabelText('Invoice date from')).toHaveProperty('value', '2026-01-01');
  });

  it('fills the date filters from a preset', async () => {
    api();
    const router = renderApp('/', ['dashboard.view']);
    await figures();

    fireEvent.click(screen.getByRole('button', { name: 'This year' }));

    const year = new Date().getFullYear();
    await waitFor(() => {
      expect(router.state.location.search).toBe(`?from=${year}-01-01&to=${year}-12-31`);
    });
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('removes a single filter from its chip', async () => {
    api();
    const router = renderApp(`/?vendorId=${ACME}&approvalStatus=APPROVED`, ['dashboard.view']);
    await figures();

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Vendor: Acme' }));

    await waitFor(() => expect(router.state.location.search).toBe('?approvalStatus=APPROVED'));
  });

  it('offers a retry when the figures cannot be loaded', async () => {
    stubApi({});
    renderApp('/', ['dashboard.view']);

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('dashboard links', () => {
  it('opens a list whose filters reproduce each linked figure', async () => {
    api();
    renderApp('/', ['dashboard.view', 'invoice.view']);
    await figures();

    expect(
      kpis()
        .getByRole('link', { name: /Total invoices/ })
        .getAttribute('href'),
    ).toBe('/invoices');
    expect(Object.fromEntries(queryOf(kpis().getByRole('link', { name: /Approved/ })))).toEqual({
      approvalStatus: 'APPROVED',
    });
    expect(
      Object.fromEntries(queryOf(actions().getByRole('link', { name: /Needs review/ }))),
    ).toEqual({
      displayStatus: 'NEEDS_REVIEW',
    });
    expect(
      Object.fromEntries(queryOf(actions().getByRole('link', { name: /Failed processing/ }))),
    ).toEqual({
      displayStatus: 'FAILED',
    });
    expect(
      actions()
        .getByRole('link', { name: /Waiting for approval/ })
        .getAttribute('href'),
    ).toBe('/reviews');
    expect(
      actions()
        .getByRole('link', { name: /Reconciliation exceptions/ })
        .getAttribute('href'),
    ).toBe('/reconciliation');
  });

  it('adds the dashboard filters to those links', async () => {
    api();
    renderApp(`/?vendorId=${ACME}&from=2026-01-01`, ['dashboard.view']);
    await figures();

    expect(Object.fromEntries(queryOf(kpis().getByRole('link', { name: /Approved/ })))).toEqual({
      approvalStatus: 'APPROVED',
      vendorId: ACME,
      from: '2026-01-01',
    });
  });

  it('does not link a figure that a filter contradicts, nor one no list can reproduce', async () => {
    api();
    renderApp('/?approvalStatus=PENDING', ['dashboard.view']);
    await figures();

    expect(screen.queryByRole('link', { name: /Approved/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Possible duplicates/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Unpaid/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Paid/ })).toBeNull();
  });

  it('links chart rows to the invoices behind them', async () => {
    api();
    renderApp('/', ['dashboard.view']);
    await figures();

    fireEvent.click(within(chart('Invoice status')).getByRole('button', { name: 'Table' }));
    expect(
      queryOf(within(chart('Invoice status')).getByRole('link', { name: 'Failed' })).get(
        'displayStatus',
      ),
    ).toBe('FAILED');

    fireEvent.click(within(chart('Amount by vendor')).getByRole('button', { name: 'Table' }));
    expect(
      queryOf(within(chart('Amount by vendor')).getByRole('link', { name: 'Acme' })).get(
        'vendorId',
      ),
    ).toBe(ACME);
  });

  it('shows All clear, without a link, for a count of zero', async () => {
    api({ ...summary, pendingReview: 0 });
    renderApp('/', ['dashboard.view']);
    await figures();

    expect(actions().queryByRole('link', { name: /Needs review/ })).toBeNull();
    expect(actions().getByText('Needs review').closest('li')?.textContent).toContain('All clear');
  });
});

describe('dashboard sections', () => {
  it('keeps the figures when only the charts fail', async () => {
    api(summary, trends, {
      '/dashboard/trends': failure('Charts are unavailable'),
    });
    renderApp('/', ['dashboard.view']);

    const list = await figures();
    expect(within(list).getByText('$99.10')).toBeTruthy();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Unable to load the charts');
    expect(alert.textContent).toContain('Charts are unavailable');
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(screen.queryAllByRole('region')).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /Failed processing/ })).toBeNull();
  });

  it('keeps the charts when only the figures fail', async () => {
    api(summary, trends, {
      '/dashboard/summary': failure('Figures are unavailable'),
    });
    renderApp('/', ['dashboard.view']);

    expect((await screen.findByRole('alert')).textContent).toContain('Figures are unavailable');
    await waitFor(() => expect(screen.getAllByRole('region').length).toBeGreaterThan(0));
    expect(screen.queryByRole('list', { name: 'Key figures' })).toBeNull();
  });

  it('lists the newest invoices and links to the full list', async () => {
    api();
    renderApp('/', ['dashboard.view', 'invoice.view']);

    const link = await screen.findByRole('link', { name: 'INV-1042' });
    expect(link.getAttribute('href')).toBe('/invoices/inv-1');
    expect(screen.getByRole('link', { name: 'View all' }).getAttribute('href')).toBe('/invoices');
  });

  it('shows the first-run guide, not empty figures, for an organisation with no invoices', async () => {
    api({
      ...summary,
      totalInvoices: 0,
      pendingReview: 0,
      approved: 0,
      duplicates: 0,
    });
    renderApp('/', ['dashboard.view', 'invoice.upload', 'user.manage']);

    expect(await screen.findByText('Welcome to InvoiceOps')).toBeTruthy();
    // The top bar has the same shortcut; this checks the card in the page content.
    const content = screen.getByRole('main');
    expect(
      within(content).getByRole('link', { name: 'Upload your first invoice' }).getAttribute('href'),
    ).toBe('/invoices/upload');
    expect(screen.getByRole('link', { name: 'Invite your team' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Key figures' })).toBeNull();
  });

  it('hides first-run buttons the user may not use', async () => {
    api({ ...summary, totalInvoices: 0 });
    renderApp('/', ['dashboard.view']);

    await screen.findByText('Welcome to InvoiceOps');
    expect(screen.queryByRole('link', { name: 'Upload your first invoice' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Invite your team' })).toBeNull();
  });

  it('keeps the figures, with a message, when filters match no invoice', async () => {
    api({ ...summary, totalInvoices: 0 });
    renderApp(`/?vendorId=${ACME}`, ['dashboard.view']);

    expect(await screen.findByText(/No invoices match/)).toBeTruthy();
    expect(screen.queryByText('Welcome to InvoiceOps')).toBeNull();
    expect(screen.getByRole('list', { name: 'Key figures' })).toBeTruthy();
  });
});
