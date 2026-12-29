import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { Capability } from '@/types/auth';
import type { InvoicePayments, PaymentDetail } from '@/types/payments';

const INVOICE_ID = '11111111-1111-4111-8111-111111111111';
const ALL: Capability[] = ['payment.view', 'payment.write', 'payment.reverse'];

const invoice = {
  id: INVOICE_ID,
  invoiceNumber: 'INV-7',
  vendor: { id: 'v1', name: 'Northwind' },
  currency: 'USD',
  totalAmount: '100.00',
  processingStatus: 'SUCCEEDED',
  approvalStatus: 'APPROVED',
  paymentStatus: 'UNPAID',
  fileName: null,
};

const settlement: InvoicePayments = {
  invoiceId: INVOICE_ID,
  currency: 'USD',
  vendorId: 'v1',
  total: '100.00',
  allocated: '40.00',
  adjusted: '0.00',
  outstanding: '60.00',
  paymentStatus: 'PARTIALLY_PAID',
  payable: true,
  notPayableReason: null,
  allocations: [],
  adjustments: [],
};

const payment: PaymentDetail = {
  id: 'p1',
  paymentNumber: 'PAY-000009',
  vendor: { id: 'v1', name: 'Northwind' },
  paymentDate: '2026-12-17',
  amount: '60.00',
  currency: 'USD',
  method: 'BANK_TRANSFER',
  reference: null,
  bankTxnRef: null,
  status: 'RECORDED',
  allocatedAmount: '60.00',
  unallocatedAmount: '0.00',
  reconciliationStatus: 'UNMATCHED',
  isDemo: false,
  createdAt: '2026-12-17T10:00:00.000Z',
  notes: null,
  createdBy: null,
  allocations: [
    {
      id: 'al1',
      paymentId: 'p1',
      invoiceId: INVOICE_ID,
      amount: '60.00',
      isOverpaymentCredit: false,
      createdBy: null,
      createdAt: '2026-12-17T10:00:00.000Z',
      reversedAt: null,
      reversedBy: null,
      reversalReason: null,
      invoice: { id: INVOICE_ID, invoiceNumber: 'INV-7', paymentStatus: 'PAID' },
    },
  ],
  matches: [],
  activity: [],
};

const page = (data: unknown[]) =>
  json(200, { data, meta: { page: 1, pageSize: 25, total: data.length } });

function stub() {
  return stubApi({
    [`/invoices/${INVOICE_ID}/payments`]: () => json(200, { data: settlement }),
    [`/invoices/${INVOICE_ID}`]: () => json(200, { data: invoice }),
    '/invoices': () => page([invoice]),
    '/vendors': () => page([{ id: 'v1', name: 'Northwind', currency: 'USD', mergedIntoId: null }]),
    '/payments/p1/allocations/al1/reverse': () => json(200, { data: payment }),
    '/payments/p1': () => json(200, { data: payment }),
    '/payments': (init) =>
      init?.method === 'POST' ? json(200, { data: payment }) : page([payment]),
  });
}

const posts = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');

afterEach(resetApp);

describe('record payment for an invoice', () => {
  it('prefills what is outstanding and sends one keyed request', async () => {
    const fetchMock = stub();
    renderApp(`/payments/new?invoiceId=${INVOICE_ID}`, ALL);

    const total = await screen.findByLabelText<HTMLInputElement>('Amount', {}, { timeout: 5000 });
    expect(total.value).toBe('60.00');
    expect(screen.getByLabelText<HTMLInputElement>('Amount for allocation 1').value).toBe('60.00');
    expect(await screen.findByText(/Outstanding \$60\.00/)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    const [, init] = posts(fetchMock)[0];
    expect(JSON.parse(init?.body as string)).toMatchObject({
      vendorId: 'v1',
      currency: 'USD',
      amount: '60.00',
      allocations: [{ invoiceId: INVOICE_ID, amount: '60.00' }],
    });
    expect(new Headers(init?.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f]{32}$/);
  });

  it('does not send an overpayment without consent and a reason', async () => {
    const fetchMock = stub();
    renderApp(`/payments/new?invoiceId=${INVOICE_ID}`, ALL);

    const amount = await screen.findByLabelText('Amount', {}, { timeout: 5000 });
    fireEvent.change(amount, { target: { value: '75' } });
    fireEvent.change(screen.getByLabelText('Amount for allocation 1'), {
      target: { value: '75' },
    });
    await screen.findByText(/more than the invoice owes/);
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(posts(fetchMock)).toHaveLength(0);

    fireEvent.click(screen.getByLabelText('Record the excess as an overpayment credit'));
    fireEvent.change(screen.getByLabelText('Reason for the overpayment'), {
      target: { value: 'Agreed advance' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(posts(fetchMock)[0][1]?.body as string)).toMatchObject({
      amount: '75.00',
      allowOverpayment: true,
      reason: 'Agreed advance',
    });
  });
});

describe('payment screens', () => {
  it('lists payments and offers recording only to those who may', async () => {
    stub();
    renderApp('/payments', ['payment.view']);

    expect(
      await screen.findByRole('link', { name: 'PAY-000009' }, { timeout: 5000 }),
    ).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Record payment' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Reconciliation' })).toBeDefined();
    expect(screen.getByText('Unmatched')).toBeDefined();
  });

  it('confirms an allocation even when it removes the form', async () => {
    const success = vi.spyOn(toast, 'success');
    let applied = false;
    const open: PaymentDetail = {
      ...payment,
      allocatedAmount: '0.00',
      unallocatedAmount: '60.00',
      allocations: [],
    };
    stubApi({
      [`/invoices/${INVOICE_ID}/payments`]: () => json(200, { data: settlement }),
      '/invoices': () => page([invoice]),
      '/payments/p1/allocations': () => {
        applied = true;
        return json(200, { data: payment });
      },
      '/payments/p1': () => json(200, { data: applied ? payment : open }),
    });
    renderApp('/payments/p1', ALL);

    fireEvent.click(await screen.findByRole('button', { name: 'Add invoice' }, { timeout: 5000 }));
    await screen.findByRole('option', { name: /INV-7/ });
    fireEvent.change(screen.getByLabelText('Invoice for allocation 1'), {
      target: { value: INVOICE_ID },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Fill in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply payment' }));

    await waitFor(() => expect(success).toHaveBeenCalledWith('Payment applied'));
    success.mockRestore();
  });

  it('blocks voiding while applied and needs a reason to reverse', async () => {
    const fetchMock = stub();
    renderApp('/payments/p1', ALL);

    const voidButton = await screen.findByRole<HTMLButtonElement>(
      'button',
      { name: 'Void payment' },
      { timeout: 5000 },
    );
    expect(voidButton.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reverse allocation to INV-7' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole<HTMLButtonElement>('button', {
      name: 'Reverse allocation',
    });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Wrong one' } });
    fireEvent.click(confirm);

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(posts(fetchMock)[0][1]?.body as string)).toEqual({ reason: 'Wrong one' });
  });
});

describe('payment list', () => {
  it('shows how much of each payment is applied and flags unallocated money', async () => {
    const partly = {
      ...payment,
      id: 'p2',
      paymentNumber: 'PAY-000010',
      amount: '100.00',
      allocatedAmount: '60.00',
      unallocatedAmount: '40.00',
    };
    stubApi({ '/payments': () => page([payment, partly]) });
    renderApp('/payments', ALL);

    const bar = await screen.findByRole('progressbar', { name: 'PAY-000010: allocated' }, { timeout: 5000 });
    expect(bar.getAttribute('aria-valuenow')).toBe('6000');
    expect(bar.getAttribute('aria-valuemax')).toBe('10000');
    expect(screen.getByText('$40.00 unallocated')).toBeDefined();
    expect(screen.getAllByText('Recorded').length).toBeGreaterThan(0);
  });

  it('explains an empty filtered list and clears the filters', async () => {
    stubApi({ '/payments': () => page([]) });
    renderApp('/payments?status=VOID', ALL);

    expect(
      await screen.findByText('No payments match these filters', {}, { timeout: 5000 }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('No payments yet')).toBeDefined();
  });
});