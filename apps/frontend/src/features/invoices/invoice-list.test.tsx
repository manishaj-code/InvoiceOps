import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { InvoiceSummary } from '@/types/invoices';
import { listPollInterval } from './api';
import { formatAdded, isOverdue, parseColumns } from './invoice-row';
import { parseListParams, rangeError, toApiQuery, withChange } from './list-params';

const base: InvoiceSummary = {
  id: 'i1',
  invoiceNumber: 'INV-1',
  vendor: { id: 'v1', name: 'Acme' },
  invoiceDate: '2026-11-05',
  dueDate: null,
  currency: 'USD',
  totalAmount: '1234.50',
  processingStatus: 'FAILED',
  reviewStatus: 'NOT_REVIEWED',
  approvalStatus: 'PENDING',
  paymentStatus: 'UNPAID',
  displayStatus: 'FAILED',
  fileName: 'one.pdf',
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 1, confirmed: 0, copies: 0 },
  isDemo: false,
  source: 'MANUAL',
  email: null,
  createdAt: '2026-11-06T10:00:00.000Z',
};
const seeded: InvoiceSummary = {
  ...base,
  id: 'i2',
  invoiceNumber: 'INV-2',
  fileName: null,
  isDemo: true,
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 0, confirmed: 0, copies: 0 },
};

const api = (total = 2, extra: Parameters<typeof stubApi>[0] = {}) =>
  stubApi({
    '/dashboard/filters': () => json(200, { data: { vendors: [] } }),
    '/invoices': () =>
      json(200, { data: total ? [base, seeded] : [], meta: { page: 1, pageSize: 25, total } }),
    ...extra,
  });

const listUrls = (fetchMock: ReturnType<typeof api>) =>
  fetchMock.mock.calls
    .map(([input]) => input as string)
    .filter((url) => url.includes('/invoices?'));

const query = (url: string) => new URL(url).searchParams;

afterEach(resetApp);

describe('list parameters', () => {
  it('ignores anything invalid in the URL', () => {
    const params = parseListParams(
      new URLSearchParams('displayStatus=NOPE&page=-2&sort=id:asc&amountMin=abc&vendorId=1'),
    );
    expect(params).toMatchObject({
      displayStatus: '',
      amountMin: '',
      vendorId: '',
      page: 1,
      sort: 'createdAt:desc',
    });
  });

  it('returns to the first page when a filter changes', () => {
    const params = parseListParams(new URLSearchParams('page=3&q=abc'));
    expect(withChange(params, { paymentStatus: 'PAID' }).toString()).toBe(
      'q=abc&paymentStatus=PAID',
    );
    expect(withChange(params, { page: 4 }).toString()).toBe('q=abc&page=4');
  });

  it('keeps a half-typed amount but sends a complete one', () => {
    const params = parseListParams(new URLSearchParams('amountMin=12.'));
    expect(params.amountMin).toBe('12.');
    expect(toApiQuery(params).amountMin).toBe('12');
  });

  it('compares amounts exactly', () => {
    const range = (amountMin: string, amountMax: string) =>
      rangeError(parseListParams(new URLSearchParams({ amountMin, amountMax })));
    expect(range('9999999999999999.99', '9999999999999999.98')).not.toBeNull();
    expect(range('10', '10.00')).toBeNull();
    expect(range('9.5', '10')).toBeNull();
  });
});

describe('added column', () => {
  const now = new Date('2026-12-21T12:00:00.000Z').getTime();
  it('is relative for a week, then the date', () => {
    expect(formatAdded('2026-12-21T11:59:40.000Z', 'en-US', now)).toBe('just now');
    expect(formatAdded('2026-12-21T07:00:00.000Z', 'en-US', now)).toBe('5 h ago');
    expect(formatAdded('2026-12-18T12:00:00.000Z', 'en-US', now)).toBe('3 days ago');
    expect(formatAdded('2026-12-10T12:00:00.000Z', 'en-US', now)).toBe('Dec 10, 2026');
  });
});

describe('invoice list', () => {
  it('shows the total beside the title, the range under the table and the processing note', async () => {
    const processing: InvoiceSummary = {
      ...base,
      id: 'i3',
      invoiceNumber: 'INV-3',
      processingStatus: 'PROCESSING',
      displayStatus: 'PROCESSING',
    };
    stubApi({
      '/dashboard/filters': () => json(200, { data: { vendors: [] } }),
      '/invoices': () =>
        json(200, { data: [base, processing], meta: { page: 1, pageSize: 25, total: 60 } }),
    });
    renderApp('/invoices', ['invoice.view']);

    expect((await screen.findByLabelText('60 in total')).textContent).toBe('60');
    expect(screen.getByText('Showing 1–25 of 60 invoices')).toBeTruthy();
    expect(screen.getByText('Live-refreshing while 1 invoice is processing')).toBeTruthy();
  });

  it('shows rows with money, statuses and flags', async () => {
    api();
    renderApp('/invoices', ['invoice.view']);

    expect((await screen.findByRole('link', { name: 'INV-1' })).getAttribute('href')).toBe(
      '/invoices/i1',
    );
    expect(screen.getAllByText('$1,234.50')).toHaveLength(2);
    expect(screen.getByText('Possible duplicate')).toBeTruthy();
    expect(screen.getByText('Demo seed record')).toBeTruthy();
    // Neither upload nor retry without the capability.
    expect(screen.queryByRole('link', { name: 'Upload invoices' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('shows how far each invoice is reconciled with the bank', async () => {
    api(2, {
      '/invoices': () =>
        json(200, {
          data: [{ ...base, reconciliationStatus: 'RECONCILED' }, seeded],
          meta: { page: 1, pageSize: 25, total: 2 },
        }),
    });
    renderApp('/invoices', ['invoice.view']);

    expect(await screen.findByRole('columnheader', { name: 'Reconciliation' })).toBeTruthy();
    expect(screen.getByText('Reconciled')).toBeTruthy();
    expect(screen.getByText('Not reconciled')).toBeTruthy();
  });

  it('turns filters, sorting and removal of a chip into query parameters', async () => {
    const fetchMock = api();
    const router = renderApp('/invoices', ['invoice.view']);
    await screen.findByRole('link', { name: 'INV-1' });

    fireEvent.click(screen.getByRole('button', { name: 'Failed' }));
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'acme' } });
    fireEvent.click(screen.getByRole('button', { name: 'Total' }));

    await waitFor(() => {
      const last = query(listUrls(fetchMock).at(-1)!);
      expect(Object.fromEntries(last)).toEqual({
        q: 'acme',
        displayStatus: 'FAILED',
        sort: 'totalAmount:asc',
        page: '1',
        pageSize: '25',
      });
    });

    expect(screen.getByRole('button', { name: 'Failed' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(router.state.location.search).not.toContain('displayStatus'));
  });

  it('reports a reversed range without sending it', async () => {
    const fetchMock = api();
    renderApp('/invoices?from=2026-12-02&to=2026-12-01', ['invoice.view']);

    expect((await screen.findByRole('alert')).textContent).toContain('"from" date');
    await screen.findByRole('link', { name: 'INV-1' });
    expect(query(listUrls(fetchMock)[0]).get('from')).toBeNull();
  });

  it('pages through results', async () => {
    const fetchMock = api(60);
    renderApp('/invoices', ['invoice.view']);

    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(query(listUrls(fetchMock).at(-1)!).get('page')).toBe('2'));
  });

  it('retries only failed invoices that have a document, and reports failures', async () => {
    const fetchMock = api(2, {
      '/retry': () => json(409, { error: { code: 'CONFLICT', message: 'Changed meanwhile' } }),
    });
    renderApp('/invoices', ['invoice.view', 'invoice.process']);
    await screen.findByRole('link', { name: 'INV-1' });

    expect(screen.queryByRole('checkbox', { name: 'Select INV-2' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all failed invoices on this page' }));
    expect(screen.getByText('1 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry 1 failed' }));

    expect(await screen.findByText('INV-1: Changed meanwhile')).toBeTruthy();
    expect(screen.getByText('Retry completed with 1 failure')).toBeTruthy();
    const retried = fetchMock.mock.calls
      .map(([input]) => input as string)
      .filter((url) => url.endsWith('/retry'));
    expect(retried).toHaveLength(1);
    expect(retried[0]).toContain('/invoices/i1/retry');
  });

  it('opens the invoice when a row is clicked', async () => {
    api();
    const router = renderApp('/invoices', ['invoice.view']);

    fireEvent.click((await screen.findAllByText('Acme'))[0]);
    await waitFor(() => expect(router.state.location.pathname).toBe('/invoices/i1'));
  });

  it('explains a failed load with the request ID and a retry', async () => {
    stubApi({
      '/dashboard/filters': () => json(200, { data: { vendors: [] } }),
      '/invoices': () =>
        json(503, { error: { code: 'UNAVAILABLE', message: 'API unreachable', requestId: 'req-42' } }),
    });
    renderApp('/invoices', ['invoice.view']);

    expect(await screen.findByText('Could not load invoices', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText('Request ID: req-42')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('says when nothing matches', async () => {
    api(0);
    renderApp('/invoices?q=zzz', ['invoice.view']);
    expect(await screen.findByText('No invoices match these filters')).toBeTruthy();
  });
});

describe('list behaviour', () => {
  it('polls only while a row is queued or processing', () => {
    expect(listPollInterval([{ processingStatus: 'SUCCEEDED' }, { processingStatus: 'FAILED' }])).toBe(false);
    expect(listPollInterval([{ processingStatus: 'SUCCEEDED' }, { processingStatus: 'QUEUED' }])).toBe(5000);
    expect(listPollInterval([{ processingStatus: 'PROCESSING' }])).toBe(5000);
    expect(listPollInterval(undefined)).toBe(false);
  });

  it('refreshes a list with a processing row and stops once it has finished', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let status: InvoiceSummary['processingStatus'] = 'PROCESSING';
      const fetchMock = stubApi({
        '/dashboard/filters': () => json(200, { data: { vendors: [] } }),
        '/invoices': () =>
          json(200, {
            data: [{ ...base, processingStatus: status, displayStatus: 'PROCESSING' }],
            meta: { page: 1, pageSize: 25, total: 1 },
          }),
      });
      renderApp('/invoices', ['invoice.view']);
      await screen.findByRole('link', { name: 'INV-1' });
      const calls = () => listUrls(fetchMock).length;
      const first = calls();

      await act(() => vi.advanceTimersByTimeAsync(5_100));
      expect(calls()).toBeGreaterThan(first);

      status = 'SUCCEEDED';
      await act(() => vi.advanceTimersByTimeAsync(5_100));
      const settled = calls();
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(calls()).toBe(settled);
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks a past due date on an unpaid invoice as overdue', () => {
    const due = { ...base, dueDate: '2026-11-01' };
    expect(isOverdue(due, '2026-11-02')).toBe(true);
    expect(isOverdue(due, '2026-11-01')).toBe(false);
    expect(isOverdue({ ...due, paymentStatus: 'PAID' }, '2026-11-02')).toBe(false);
    expect(isOverdue({ ...base, dueDate: null }, '2026-11-02')).toBe(false);
  });

  it('shows the processing, review and approval columns only when chosen', () => {
    expect([...parseColumns('review,bogus,approval')]).toEqual(['review', 'approval']);
    expect(parseColumns('').size).toBe(0);
  });

  it('keeps the detail columns out of the default view', async () => {
    api();
    renderApp('/invoices', ['invoice.view']);
    await screen.findByRole('link', { name: 'INV-1' });
    expect(screen.queryByRole('columnheader', { name: 'Review' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Stage' })).toBeTruthy();
  });

  it('brings back an optional column from the Columns menu and remembers it', async () => {
    api();
    window.localStorage.removeItem('invoiceops.invoice-columns');
    renderApp('/invoices', ['invoice.view']);
    await screen.findByRole('link', { name: 'INV-1' });

    fireEvent.keyDown(screen.getByRole('button', { name: 'Columns' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Review' }));

    expect(await screen.findByRole('columnheader', { name: 'Review' })).toBeTruthy();
    expect(window.localStorage.getItem('invoiceops.invoice-columns')).toBe('review');
    window.localStorage.removeItem('invoiceops.invoice-columns');
  });

  it('offers retry in the row menu only for a failed invoice with a document', async () => {
    api();
    renderApp('/invoices', ['invoice.view', 'invoice.process']);
    await screen.findByRole('link', { name: 'INV-1' });

    fireEvent.keyDown(screen.getByRole('button', { name: 'Actions for INV-1' }), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: 'Retry processing' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Download document' })).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    fireEvent.keyDown(screen.getByRole('button', { name: 'Actions for INV-2' }), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: 'Open' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Download document' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Retry processing' })).toBeNull();
  });

  it('invites the first upload only to someone who may upload', async () => {
    api(0);
    renderApp('/invoices', ['invoice.view', 'invoice.upload']);
    expect(await screen.findByText('No invoices yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Upload your first invoice' })).toBeTruthy();
  });

  it('clears the filters from the empty state', async () => {
    api(0);
    const router = renderApp('/invoices?q=zzz', ['invoice.view']);
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('dismisses the retry result', async () => {
    api(2, { '/retry': () => json(200, { data: {} }) });
    renderApp('/invoices', ['invoice.view', 'invoice.process']);
    await screen.findByRole('link', { name: 'INV-1' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all failed invoices on this page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry 1 failed' }));
    expect(await screen.findByText('1 queued for processing')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByText('1 queued for processing')).toBeNull());
  });
});

