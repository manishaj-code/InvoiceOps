/** The payment and vendor controls of the invoice page. */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { Capability } from '@/types/auth';

vi.mock('@/components/document-viewer/DocumentViewer', () => ({
  DocumentViewer: () => <p>Viewer</p>,
}));

const invoice = (approvalStatus: 'PENDING' | 'APPROVED') => ({
  id: 'inv1',
  invoiceNumber: 'INV-7',
  vendor: null,
  currency: 'USD',
  totalAmount: '100.00',
  processingStatus: 'SUCCEEDED',
  reviewStatus: 'REVIEWED',
  approvalStatus,
  paymentStatus: 'PARTIALLY_PAID',
  displayStatus: approvalStatus === 'APPROVED' ? 'APPROVED' : 'NEEDS_REVIEW',
  fileName: 'seven.pdf',
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 0, confirmed: 0, copies: 0 },
  isDemo: false,
  document: null,
  providerMode: null,
  validationStatus: null,
  version: 1,
  submittedById: null,
});

const candidate = { id: 'v1', name: 'Northwind', currency: 'USD', mergedIntoId: null };

function stub(approvalStatus: 'PENDING' | 'APPROVED') {
  return stubApi({
    '/invoices/inv1/payments': () =>
      json(200, {
        data: {
          invoiceId: 'inv1',
          currency: 'USD',
          vendorId: null,
          total: '100.00',
          allocated: '40.00',
          adjusted: '0.00',
          outstanding: '60.00',
          paymentStatus: 'PARTIALLY_PAID',
          payable: true,
          notPayableReason: null,
          allocations: [],
          adjustments: [],
        },
      }),
    '/invoices/inv1/vendor': () =>
      json(200, { data: { invoiceId: 'inv1', vendorId: 'v1', checksRefreshed: true } }),
    '/vendors/suggest': () => json(200, { data: { exact: null, similar: [] } }),
    '/vendors': () =>
      json(200, { data: [candidate], meta: { page: 1, pageSize: 100, total: 1 } }),
    '/invoices/inv1': () => json(200, { data: invoice(approvalStatus) }),
  });
}

const WRITER: Capability[] = [
  'invoice.view',
  'vendor.view',
  'vendor.write',
  'payment.view',
  'payment.write',
];

afterEach(resetApp);

describe('invoice page money controls', () => {
  it('offers payment for an approved invoice and shows what is outstanding', async () => {
    stub('APPROVED');
    renderApp('/invoices/inv1', WRITER);

    const record = await screen.findByRole('link', { name: 'Record payment' }, { timeout: 5000 });
    expect(record.getAttribute('href')).toBe('/payments/new?invoiceId=inv1');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Payments' }), { button: 0 });
    const settlement = await screen.findByLabelText('Settlement');
    expect(within(settlement).getByText('$60.00')).toBeDefined();
    // Approved invoices keep their vendor; only an admin may adjust.
    expect(screen.queryByRole('button', { name: 'Link vendor' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add adjustment' })).toBeNull();
  });

  it('hides payments from someone without the capability', async () => {
    const fetchMock = stub('APPROVED');
    renderApp('/invoices/inv1', ['invoice.view']);

    await screen.findByRole('heading', { name: 'seven.pdf' }, { timeout: 5000 });
    expect(screen.queryByRole('tab', { name: 'Payments' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Record payment' })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([url]) => (url as string).includes('/invoices/inv1/payments')),
    ).toBe(false);
  });

  it('links a vendor only after one is chosen', async () => {
    const fetchMock = stub('PENDING');
    renderApp('/invoices/inv1', WRITER);

    fireEvent.click(await screen.findByRole('button', { name: 'Link vendor' }, { timeout: 5000 }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Link vendor' });
    expect(confirm.disabled).toBe(true);
    await within(dialog).findByRole('option', { name: 'Northwind' });
    fireEvent.change(within(dialog).getByLabelText('Vendor'), { target: { value: 'v1' } });
    fireEvent.click(confirm);

    await waitFor(() => {
      const posted = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
      expect(JSON.parse(posted?.[1]?.body as string)).toEqual({ vendorId: 'v1' });
    });
  });
});
