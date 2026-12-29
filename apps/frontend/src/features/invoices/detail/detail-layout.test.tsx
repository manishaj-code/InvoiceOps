import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { InvoiceDetail, InvoiceJob } from '@/types/invoices';

vi.mock('@/components/document-viewer/DocumentViewer', () => ({
  DocumentViewer: ({ fileName }: { fileName: string }) => <p>Viewer: {fileName}</p>,
}));

const job: InvoiceJob = {
  id: 'j1',
  attempt: 1,
  status: 'SUCCEEDED',
  stage: 'CLEANUP',
  providerMode: 'DEMO',
  lastError: null,
  startedAt: '2026-12-16T10:00:00.000Z',
  nextRunAt: '2026-12-16T10:00:00.000Z',
  createdAt: '2026-12-16T10:00:00.000Z',
  updatedAt: '2026-12-16T10:05:00.000Z',
};

const invoice: InvoiceDetail = {
  id: 'inv1',
  invoiceNumber: 'INV-7',
  vendor: { id: 'v1', name: 'Acme Traders' },
  invoiceDate: '2026-11-01',
  dueDate: null,
  currency: 'USD',
  totalAmount: '175.00',
  processingStatus: 'SUCCEEDED',
  reviewStatus: 'NEEDS_REVIEW',
  approvalStatus: 'PENDING',
  paymentStatus: 'UNPAID',
  displayStatus: 'NEEDS_REVIEW',
  fileName: 'a.pdf',
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 1, confirmed: 0, copies: 0 },
  isDemo: false,
  source: 'MANUAL',
  email: null,
  createdAt: '2026-12-16T10:00:00.000Z',
  validationStatus: 'VALID',
  providerMode: 'DEMO',
  document: { fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 10 },
  counts: { fields: 0, lineItems: 0, approvals: 0 },
  version: 1,
  submittedById: null,
};

function open(detail = invoice, capabilities: string[] = ['invoice.view', 'invoice.submit']) {
  stubApi({
    '/invoices/inv1/job': () =>
      json(200, { data: { processingStatus: 'SUCCEEDED', latest: job, attempts: [job] } }),
    '/invoices/inv1/extraction': () =>
      json(200, {
        data: {
          providerMode: 'DEMO',
          pagesComplete: 1,
          pageCount: 1,
          warnings: [],
          normalize: { state: 'NOT_RUN', modelId: null, region: null, promptVersion: null },
          fields: [],
          lineItems: [],
          summary: { totalFields: 0, fieldsNeedingReview: 0, fieldsWithoutLocation: 0 },
        },
      }),
    '/invoices/inv1/validation': () => json(200, { data: { latest: null, history: [] } }),
    '/invoices/inv1/document': () => new Response('%PDF-1.7'),
    '/invoices/inv1': () => json(200, { data: detail }),
  });
  renderApp('/invoices/inv1', capabilities as never);
}

afterEach(resetApp);

describe('invoice detail layout', () => {
  it('shows the progress stepper and a subtitle under the title', async () => {
    open();
    await screen.findByRole('heading', { level: 1, name: 'a.pdf' });

    const steps = screen.getByRole('list', { name: 'Invoice progress' });
    expect(within(steps).getByText('Processed').closest('li')?.getAttribute('aria-current')).toBeNull();
    expect(within(steps).getByText('Reviewed').closest('li')?.getAttribute('aria-current')).toBe('step');
    expect(screen.getByText(/Acme Traders · INV-7 · .*2026.* · \$175\.00/)).toBeDefined();
  });

  it('offers a single primary action and keeps the rest in a menu', async () => {
    open();
    expect(await screen.findByRole('button', { name: 'Submit for approval' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Retry processing' })).toBeNull();

    fireEvent.keyDown(screen.getByRole('button', { name: 'More actions' }), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: 'Download document' })).toBeDefined();
  });

  it('summarises a finished run and opens the stage timeline on request', async () => {
    open();
    const bar = await screen.findByRole('region', { name: 'Processing summary' });
    expect(bar.textContent).toContain('Demo AI adapter');
    // What needs a person is counted once, in the attention card, not repeated here.
    expect(bar.textContent).not.toContain('possible duplicate');
    expect(screen.queryByRole('list', { name: 'Processing stages' })).toBeNull();

    fireEvent.click(within(bar).getByRole('button', { name: /Details/ }));
    expect(await screen.findByRole('list', { name: 'Processing stages' })).toBeDefined();
    expect(within(bar).getByRole('button', { name: /Hide details/ }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('switches between document and data below the wide layout', async () => {
    open();
    await screen.findByRole('heading', { level: 1, name: 'a.pdf' });
    const group = screen.getByRole('group', { name: 'Detail view' });
    const data = within(group).getByRole('button', { name: 'Data' });
    const document = within(group).getByRole('button', { name: 'Document' });
    expect(data.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(document);
    expect(document.getAttribute('aria-pressed')).toBe('true');
    // Both stay mounted, so a selection made in one is still there in the other.
    expect(await screen.findByText('Viewer: a.pdf')).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Validation' })).toBeDefined();
  });
});
