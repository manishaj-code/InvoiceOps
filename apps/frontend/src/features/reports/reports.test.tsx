import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { ReportInfo, ReportPreview } from '@/types/reports';
import { saveFile } from '@/utils/save-file';

vi.mock('@/utils/save-file', () => ({ saveFile: vi.fn() }));

const catalog: ReportInfo[] = [
  {
    type: 'invoices',
    title: 'Invoice summary',
    dateLabel: 'Invoice date',
    filters: ['from', 'to', 'status'],
    statuses: ['NEEDS_REVIEW', 'APPROVED'],
    paymentStatuses: [],
  },
  {
    type: 'reconciliation',
    title: 'Reconciliation summary',
    dateLabel: 'Transaction date',
    filters: ['from', 'to'],
    statuses: [],
    paymentStatuses: [],
  },
];

const preview: ReportPreview = {
  type: 'invoices',
  title: 'Invoice summary',
  columns: [
    { key: 'invoiceNumber', label: 'Invoice', type: 'text' },
    { key: 'currency', label: 'Currency', type: 'text' },
    { key: 'total', label: 'Total', type: 'money' },
    { key: 'status', label: 'Status', type: 'text' },
  ],
  rows: [{ id: 'inv1', invoiceNumber: 'INV-7', currency: 'USD', total: '1234.50', status: 'APPROVED' }],
  totals: [{ currency: 'USD', values: { total: '9999.00' } }],
};

function open(path = '/reports?report=invoices') {
  const report = (body: ReportPreview) => () =>
    json(200, { data: body, meta: { page: 1, pageSize: 25, total: body.rows.length } });
  const fetchMock = stubApi({
    '/reports': () => json(200, { data: catalog }),
    '/reports/invoices': report(preview),
    '/reports/reconciliation': report({ ...preview, type: 'reconciliation', rows: [], totals: [] }),
  });
  renderApp(path, ['report.view', 'report.export']);
  return fetchMock;
}

const urls = (fetchMock: ReturnType<typeof open>, type: string) =>
  fetchMock.mock.calls
    .map(([url]) => new URL(url as string, 'http://test'))
    .filter((url) => url.pathname.endsWith(`/reports/${type}`));

afterEach(() => {
  resetApp();
  vi.clearAllMocks();
});

describe('reports', () => {
  it('lists the available reports as cards that open one', async () => {
    const fetchMock = open('/reports');

    const card = await screen.findByRole<HTMLAnchorElement>('link', { name: /Invoice summary/ });
    expect(card.getAttribute('href')).toBe('/reports?report=invoices');
    expect(within(card).getByText(/Every invoice with its vendor/)).toBeDefined();
    expect(screen.getByRole('link', { name: /Reconciliation summary/ })).toBeDefined();
    // Nothing is previewed until a report is chosen.
    expect(urls(fetchMock, 'invoices')).toEqual([]);

    fireEvent.click(card);
    expect(await screen.findByRole('link', { name: 'INV-7' })).toBeDefined();
  });

  it('previews rows and the totals over all of them', async () => {
    open();

    const link = await screen.findByRole<HTMLAnchorElement>('link', { name: 'INV-7' });
    expect(link.getAttribute('href')).toBe('/invoices/inv1');
    expect(screen.getByRole('cell', { name: '$1,234.50' })).toBeDefined();
    expect(screen.getByRole('cell', { name: 'Approved' })).toBeDefined();
    const totals = screen.getByRole('region', { name: 'Totals' });
    expect(within(totals).getByText('$9,999.00')).toBeDefined();
  });

  it('sends the chosen filters and drops them for another report', async () => {
    const fetchMock = open();
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'APPROVED' } });
    await waitFor(() =>
      expect(urls(fetchMock, 'invoices').at(-1)?.searchParams.get('status')).toBe('APPROVED'),
    );

    fireEvent.click(screen.getByRole('link', { name: /All reports/ }));
    fireEvent.click(await screen.findByRole('link', { name: /Reconciliation summary/ }));

    expect(await screen.findByText('No rows match these filters')).toBeDefined();
    expect(screen.queryByLabelText('Status')).toBeNull();
    expect(urls(fetchMock, 'reconciliation')[0].searchParams.get('status')).toBeNull();
  });

  it('downloads the filtered report under the name the server gives', async () => {
    const fetchMock = open('/reports?report=invoices&from=2026-01-01');
    fireEvent.click(await screen.findByRole('button', { name: 'Download CSV' }));

    await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
    const request = urls(fetchMock, 'invoices').at(-1);
    expect(request?.searchParams.get('format')).toBe('csv');
    expect(request?.searchParams.get('from')).toBe('2026-01-01');
    // The stub sends no Content-Disposition, so the fallback name applies.
    expect(vi.mocked(saveFile).mock.calls[0][1]).toBe('invoices-report.csv');
  });

  it('does not ask for a reversed date range', async () => {
    const fetchMock = open('/reports?report=invoices&from=2026-02-01&to=2026-01-01');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'From date must be on or before To date.',
    );
    expect(urls(fetchMock, 'invoices')).toEqual([]);
  });

  it('offers to clear the filters when none match, keeping the report', async () => {
    const fetchMock = stubApi({
      '/reports': () => json(200, { data: catalog }),
      '/reports/invoices': () =>
        json(200, { data: { ...preview, rows: [], totals: [] }, meta: { page: 1, pageSize: 25, total: 0 } }),
    });
    renderApp('/reports?report=invoices&status=APPROVED', ['report.view', 'report.export']);

    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));

    await waitFor(() =>
      expect(urls(fetchMock, 'invoices').at(-1)?.searchParams.get('status')).toBeNull(),
    );
    expect(screen.getByRole('heading', { name: 'Invoice summary' })).toBeDefined();
  });

  it('says the filters are kept when the report cannot be loaded', async () => {
    stubApi({
      '/reports': () => json(200, { data: catalog }),
      '/reports/invoices': () =>
        json(500, { error: { code: 'INTERNAL_ERROR', message: 'Service unavailable' } }),
    });
    renderApp('/reports?report=invoices&status=APPROVED', ['report.view']);

    expect(await screen.findByText('Could not load report data', undefined, { timeout: 8000 })).toBeDefined();
    expect(screen.getByText('Your filters are preserved.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDefined();
  });
});
