import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { InvoiceDetail, InvoiceJob } from '@/types/invoices';
import { jobSteps } from './job-timeline';

// The viewer has its own tests; here only whether it is shown matters.
vi.mock('@/components/document-viewer/DocumentViewer', () => ({
  DocumentViewer: ({ fileName }: { fileName: string }) => <p>Viewer: {fileName}</p>,
}));

const job = (over: Partial<InvoiceJob> = {}): InvoiceJob => ({
  id: 'j1',
  attempt: 1,
  status: 'FAILED',
  stage: 'POLL_TEXTRACT',
  providerMode: 'DEMO',
  lastError: 'Processing timed out',
  startedAt: '2026-12-16T10:00:00.000Z',
  nextRunAt: '2026-12-16T10:00:00.000Z',
  createdAt: '2026-12-16T10:00:00.000Z',
  updatedAt: '2026-12-16T10:05:00.000Z',
  ...over,
});

const invoice = (over: Partial<InvoiceDetail> = {}): InvoiceDetail => ({
  id: 'inv1',
  invoiceNumber: null,
  vendor: null,
  invoiceDate: null,
  dueDate: null,
  currency: null,
  totalAmount: null,
  processingStatus: 'FAILED',
  reviewStatus: 'NOT_REVIEWED',
  approvalStatus: 'PENDING',
  paymentStatus: 'UNPAID',
  displayStatus: 'FAILED',
  fileName: 'first.pdf',
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 1, confirmed: 0, copies: 0 },
  isDemo: false,
  source: 'MANUAL',
  email: null,
  createdAt: '2026-12-16T10:00:00.000Z',
  validationStatus: null,
  providerMode: 'DEMO',
  document: { fileName: 'first.pdf', mimeType: 'application/pdf', sizeBytes: 10 },
  counts: { fields: 0, lineItems: 0, approvals: 0 },
  version: 1,
  submittedById: null,
  ...over,
});

const emptyExtraction = {
  providerMode: null,
  pagesComplete: null,
  pageCount: null,
  warnings: [],
  normalize: { state: 'NOT_RUN', modelId: null, region: null, promptVersion: null },
  fields: [],
  lineItems: [],
  summary: { totalFields: 0, fieldsNeedingReview: 0, fieldsWithoutLocation: 0 },
};

function stub(detail: InvoiceDetail, latest: InvoiceJob | null) {
  return stubApi({
    '/invoices/inv1/retry': () => json(200, { data: {} }),
    '/invoices/inv1/extraction': () => json(200, { data: emptyExtraction }),
    '/invoices/inv1/job': () =>
      json(200, {
        data: {
          processingStatus: detail.processingStatus,
          latest,
          attempts: latest ? [latest] : [],
        },
      }),
    '/invoices/inv1/activity': () =>
      json(200, {
        data: [
          {
            id: 'a1',
            source: 'AUDIT',
            action: 'invoice.process_failed',
            actor: null,
            comment: null,
            createdAt: '2026-12-16T10:05:00.000Z',
          },
        ],
      }),
    '/invoices/inv1/document': () => new Response('%PDF-1.7'),
    '/invoices/inv1': () => json(200, { data: detail }),
  });
}

afterEach(resetApp);

describe('jobSteps', () => {
  const states = (over: Partial<InvoiceJob>) => jobSteps(job(over)).map((step) => step.state);

  it('marks earlier stages done and the current one by job status', () => {
    expect(states({ status: 'FAILED' })).toEqual([
      'done',
      'done',
      'failed',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    expect(states({ status: 'RUNNING' })[2]).toBe('active');
    expect(states({ status: 'WAITING' })[2]).toBe('waiting');
    expect(states({ status: 'DEAD' })[2]).toBe('failed');
    expect(new Set(states({ status: 'SUCCEEDED' }))).toEqual(new Set(['done']));
  });
});

describe('invoice detail page', () => {
  it('shows statuses, the document, the stage timeline and the error', async () => {
    stub(invoice(), job());
    renderApp('/invoices/inv1', ['invoice.view', 'invoice.process']);

    expect(await screen.findByRole('heading', { name: 'first.pdf' })).toBeDefined();
    const chips = screen.getByRole('list', { name: 'Invoice status' });
    expect(within(chips).getByText('Possible duplicate')).toBeDefined();
    expect(within(chips).getByText('Demo extraction')).toBeDefined();
    expect(within(chips).queryByText('Validation')).toBeNull();

    expect(await screen.findByText('Viewer: first.pdf')).toBeDefined();
    const stages = await screen.findByRole('list', { name: 'Processing stages' });
    expect(within(stages).getByText('Extract text').parentElement!.textContent).toContain('Failed');
    const failure = screen.getByRole('alert');
    expect(failure.textContent).toContain('Extraction failed during Extract text');
    expect(failure.textContent).toContain('Processing timed out');
    expect(screen.getByText('Demo AI adapter')).toBeDefined();
    expect(await screen.findByText('Not extracted yet')).toBeDefined();
    // Actions whose endpoints do not exist yet are not offered.
    expect(screen.queryByRole('button', { name: /approve|submit|payment/i })).toBeNull();
  });

  it('retries a failed invoice', async () => {
    const fetchMock = stub(invoice(), job());
    renderApp('/invoices/inv1', ['invoice.view', 'invoice.process']);

    fireEvent.click(await screen.findByRole('button', { name: 'Retry processing' }));

    await vi.waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => (url as string).endsWith('/inv1/retry') && init?.method === 'POST',
        ),
      ).toBe(true),
    );
  });

  it('offers no retry without the capability', async () => {
    stub(invoice(), job());
    renderApp('/invoices/inv1', ['invoice.view']);
    await screen.findByRole('heading', { name: 'first.pdf' });
    expect(screen.queryByRole('button', { name: 'Retry processing' })).toBeNull();
  });

  it('lists activity on its tab', async () => {
    stub(invoice(), job());
    renderApp('/invoices/inv1', ['invoice.view']);

    const tab = await screen.findByRole('tab', { name: 'Activity' });
    fireEvent.mouseDown(tab);

    const list = await screen.findByRole('list', { name: 'Activity' });
    expect(within(list).getByText('Invoice process failed')).toBeDefined();
    expect(within(list).getByText(/System/)).toBeDefined();
  });

  it('explains a demo seed record and never asks for its document', async () => {
    const fetchMock = stub(
      invoice({ document: null, fileName: null, isDemo: true, invoiceNumber: 'D-1' }),
      null,
    );
    renderApp('/invoices/inv1', ['invoice.view', 'invoice.process']);

    expect(await screen.findByText('Demo seed record – no document')).toBeDefined();
    expect(await screen.findByText('This invoice has not been queued for processing.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Retry processing' })).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => (url as string).endsWith('/document'))).toBe(false);
  });

  it('says when the invoice does not exist', async () => {
    stubApi({});
    renderApp('/invoices/nope', ['invoice.view']);
    expect(await screen.findByText('Invoice not found')).toBeDefined();
  });
});
