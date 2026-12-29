import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { Capability } from '@/types/auth';
import type { VendorDetail } from '@/types/vendors';

const vendor: VendorDetail = {
  id: 'v1',
  name: 'Northwind',
  address: null,
  email: null,
  phone: null,
  gstin: null,
  taxRegNo: null,
  currency: 'USD',
  isActive: true,
  mergedIntoId: null,
  isDemo: false,
  createdAt: '2026-12-17T10:00:00.000Z',
  updatedAt: '2026-12-17T10:00:00.000Z',
  invoiceCount: 2,
  totals: [{ currency: 'USD', invoiced: '150.00', paid: '40.00', outstanding: '110.00' }],
};
const other = { ...vendor, id: 'v2', name: 'Contoso' };

const page = (data: unknown[]) =>
  json(200, { data, meta: { page: 1, pageSize: 25, total: data.length } });

function stub() {
  return stubApi({
    '/vendors/v1/invoices': () => page([]),
    '/vendors/v1/payments': () => page([]),
    '/vendors/v1/merge': () =>
      json(200, {
        data: {
          mergedId: 'v1',
          intoId: 'v2',
          movedInvoices: 2,
          movedPayments: 0,
          checksRefreshed: true,
        },
      }),
    '/vendors/v1': () => json(200, { data: vendor }),
    '/vendors/v2': () => json(200, { data: other }),
    '/vendors': (init) =>
      init?.method === 'POST' ? json(200, { data: other }) : page([vendor, other]),
  });
}

const posts = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');

const ADMIN: Capability[] = ['vendor.view', 'vendor.write', 'vendor.admin', 'payment.view'];

afterEach(resetApp);

describe('vendor screens', () => {
  it('creates a vendor only once the name is given', async () => {
    const fetchMock = stub();
    renderApp('/vendors', ADMIN);

    fireEvent.click(await screen.findByRole('button', { name: 'Add vendor' }, { timeout: 5000 }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add vendor' }));
    expect(await within(dialog).findByText('Enter a name')).toBeDefined();
    expect(posts(fetchMock)).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Contoso' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add vendor' }));

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(posts(fetchMock)[0][1]?.body as string)).toMatchObject({ name: 'Contoso' });
  });

  it('merges only after an explicit confirmation', async () => {
    const fetchMock = stub();
    renderApp('/vendors/v1', ADMIN);

    expect(await screen.findByText('$110.00', {}, { timeout: 5000 })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
    const dialog = await screen.findByRole('dialog');
    const merge = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Merge vendors' });
    await within(dialog).findByRole('option', { name: 'Contoso' });
    // The vendor being merged is not offered as its own target.
    expect(within(dialog).queryByRole('option', { name: 'Northwind' })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Vendor to keep'), { target: { value: 'v2' } });
    expect(merge.disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(merge);

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(posts(fetchMock)[0][1]?.body as string)).toEqual({
      intoId: 'v2',
      confirm: true,
    });
  });

  it('shows a read-only view without payment history to an approver', async () => {
    const fetchMock = stub();
    renderApp('/vendors/v1', ['vendor.view']);

    await screen.findByRole('heading', { name: 'Northwind' }, { timeout: 5000 });
    for (const name of ['Edit', 'Deactivate', 'Merge']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByText('Payment history')).toBeNull();
    expect(
      fetchMock.mock.calls.some(([url]) => (url as string).includes('/vendors/v1/payments')),
    ).toBe(false);
  });

  it('holds the vendor filters in the URL and offers to clear them', async () => {
    const fetchMock = stub();
    renderApp('/vendors?q=north&state=ALL', ADMIN);

    await screen.findByRole('link', { name: 'Northwind' }, { timeout: 5000 });
    expect(screen.getByLabelText<HTMLInputElement>('Search vendors').value).toBe('north');
    expect(screen.getByLabelText<HTMLSelectElement>('Vendor state').value).toBe('ALL');
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => typeof url === 'string' && url.includes('q=north') && url.includes('state=ALL'),
        ),
      ).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Search vendors').value).toBe(''),
    );
    expect(screen.getByLabelText<HTMLSelectElement>('Vendor state').value).toBe('ACTIVE');
  });

  it('says why the list is empty and how to leave a filter', async () => {
    stubApi({ '/vendors': () => page([]) });
    renderApp('/vendors?q=zzz', ADMIN);

    expect(await screen.findByText('No vendors match', {}, { timeout: 5000 })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Clear filters' }).length).toBeGreaterThan(0);
  });});
