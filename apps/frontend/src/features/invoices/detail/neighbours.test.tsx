import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import { listState, readList } from './neighbours';

const invoice = (id: string, invoiceNumber: string) => ({
  id,
  invoiceNumber,
  vendor: null,
  invoiceDate: null,
  dueDate: null,
  currency: 'USD',
  totalAmount: '10.00',
  processingStatus: 'SUCCEEDED',
  reviewStatus: 'NEEDS_REVIEW',
  approvalStatus: 'PENDING',
  paymentStatus: 'UNPAID',
  displayStatus: 'NEEDS_REVIEW',
  fileName: null,
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 0, confirmed: 0, copies: 0 },
  isDemo: false,
  createdAt: '2026-12-16T10:00:00.000Z',
  validationStatus: 'VALID',
  providerMode: null,
  document: null,
  counts: { fields: 0, lineItems: 0, approvals: 0 },
  version: 1,
  submittedById: null,
});

afterEach(resetApp);

describe('readList', () => {
  it('accepts the state a list sends and nothing else', () => {
    expect(readList(listState(['a'], 'page=2'))).toEqual({ ids: ['a'], search: 'page=2' });
    expect(readList(listState(['a']))).toEqual({ ids: ['a'], search: undefined });
    expect(readList(null)).toBeNull();
    expect(readList({ list: { ids: 'a' } })).toBeNull();
  });
});

describe('previous and next invoice', () => {
  const stub = () =>
    stubApi({
      '/invoices/i1': () => json(200, { data: invoice('i1', 'A-1') }),
      '/invoices/i2': () => json(200, { data: invoice('i2', 'A-2') }),
      '/invoices': () =>
        json(200, {
          data: [invoice('i1', 'A-1'), invoice('i2', 'A-2')],
          meta: { page: 1, pageSize: 25, total: 2 },
        }),
    });

  it('steps through the list the invoice was opened from', async () => {
    stub();
    renderApp('/invoices', ['invoice.view']);
    fireEvent.click(await screen.findByRole('link', { name: 'A-1' }, { timeout: 5000 }));

    const next = await screen.findByRole('link', { name: 'Next invoice' }, { timeout: 5000 });
    expect(screen.getByText('#1 in list')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Previous invoice' })).toHaveProperty('disabled', true);

    fireEvent.click(next);
    expect(await screen.findByRole('heading', { level: 1, name: 'A-2' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Previous invoice' })).toBeDefined();
  });

  it('is absent when the invoice was opened directly', async () => {
    stub();
    renderApp('/invoices/i1', ['invoice.view']);
    await screen.findByRole('heading', { level: 1, name: 'A-1' }, { timeout: 5000 });
    expect(screen.queryByRole('navigation', { name: 'Invoices in this list' })).toBeNull();
  });
});
