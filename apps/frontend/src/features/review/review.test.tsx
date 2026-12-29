import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { ProcessingStatus } from '@/types/enums';
import type { Capability } from '@/types/auth';
import type { ExtractedField, Extraction } from '@/types/extraction';
import type { InvoiceDetail } from '@/types/invoices';
import type { DuplicateMatch, Validation } from '@/types/review';
import { useDuplicates, useValidation } from './api';

vi.mock('@/components/document-viewer/DocumentViewer', () => ({
  DocumentViewer: () => <p>Viewer</p>,
}));

const invoice = (over: Partial<InvoiceDetail> = {}): InvoiceDetail => ({
  id: 'inv1',
  invoiceNumber: 'INV-7',
  vendor: { id: 'v1', name: 'Acme' },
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
  document: null,
  counts: { fields: 1, lineItems: 1, approvals: 0 },
  version: 4,
  submittedById: null,
  ...over,
});

const total: ExtractedField = {
  id: 'f-total',
  fieldKey: 'amount.total',
  group: 'Financial',
  rawText: '175.00',
  extractedValue: '175.00',
  normalizedValue: null,
  currentValue: '175.00',
  source: 'TEXTRACT',
  confidence: 99,
  page: null,
  bbox: null,
  evidence: null,
  transformation: null,
  reviewRequired: false,
  correctedAt: null,
  correctedBy: null,
  reviewedAt: null,
  reviewedBy: null,
  corrections: [],
};

const extraction: Extraction = {
  providerMode: 'DEMO',
  pagesComplete: true,
  pageCount: 1,
  warnings: [],
  normalize: { state: 'UNAVAILABLE', modelId: null, region: null, promptVersion: null },
  fields: [total],
  lineItems: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      lineNo: 1,
      description: 'Paper',
      quantity: '2',
      unit: null,
      unitPrice: null,
      discount: null,
      taxRate: null,
      taxAmount: null,
      lineTotal: '100.00',
      page: null,
      bbox: null,
      confidence: null,
      cells: null,
      source: 'TEXTRACT',
      reviewRequired: false,
    },
  ],
  summary: { totalFields: 1, fieldsNeedingReview: 0, fieldsWithoutLocation: 1 },
};

const validation: Validation = {
  latest: {
    id: 'val1',
    status: 'INVALID',
    runAt: '2026-12-16T10:00:00.000Z',
    results: [
      {
        code: 'F005',
        severity: 'ERROR',
        status: 'FAILED',
        message: 'Total does not match',
        fieldKey: 'amount.total',
        expected: '100.00',
        actual: '175.00',
      },
      { code: 'M001', severity: 'ERROR', status: 'PASSED', message: 'Number is present' },
    ],
  },
  history: [{ id: 'val1', status: 'INVALID', runAt: '2026-12-16T10:00:00.000Z', failed: 1 }],
};

const match: DuplicateMatch = {
  id: 'd1',
  kind: 'EXACT_INVOICE',
  score: '0.9500',
  reasons: [{ signal: 'number', detail: 'Same vendor and invoice number', weight: 0.6 }],
  decision: 'PENDING',
  isNewer: true,
  matched: invoice({ id: 'inv0', fileName: 'older.pdf' }),
};

const reviewed = () =>
  json(200, {
    data: { invoiceId: 'inv1', reviewedFieldKeys: ['amount.total'], checksRefreshed: true },
  });

const saved = () =>
  json(200, {
    data: { changedFields: [], lineItemsChanged: true, checksRefreshed: true },
  });

interface Overrides {
  extraction?: Extraction;
  validation?: Validation | (() => Validation);
  duplicates?: DuplicateMatch[];
  /** The answer to marking fields as reviewed (`POST /invoices/:id/fields/review`). */
  review?: () => Response;
  /** The answer to a correction (`PATCH /invoices/:id`). */
  patch?: () => Response;
  activity?: unknown[];
}

async function open(
  detail = invoice(),
  capabilities: Capability[] = ['invoice.view', 'invoice.correct', 'invoice.submit'],
  overrides: Overrides = {},
) {
  const fetchMock = stubApi({
    '/invoices/inv1/job': () =>
      json(200, { data: { processingStatus: 'SUCCEEDED', latest: null, attempts: [] } }),
    '/invoices/inv1/extraction': () => json(200, { data: overrides.extraction ?? extraction }),
    '/invoices/inv1/validation': () => {
      const current = overrides.validation ?? validation;
      return json(200, { data: typeof current === 'function' ? current() : current });
    },
    '/invoices/inv1/duplicates': () => json(200, { data: overrides.duplicates ?? [match] }),
    '/invoices/inv1/fields/review': () => (overrides.review ?? reviewed)(),
    '/invoices/inv1/activity': () => json(200, { data: overrides.activity ?? [] }),
    '/invoices/inv1/submit': () =>
      json(422, {
        error: { code: 'DUPLICATE_BLOCKS_APPROVAL', message: 'Decide the matches first' },
      }),
    '/duplicates/d1/decision': () => json(200, { data: {} }),
    '/invoices/inv1': (init) =>
      init?.method === 'PATCH' ? (overrides.patch ?? saved)() : json(200, { data: detail }),
  });
  renderApp('/invoices/inv1', capabilities);
  await screen.findByRole('region', { name: 'Financial' });
  return fetchMock;
}

type Mock = Awaited<ReturnType<typeof open>>;

const sent = (fetchMock: Mock, method: string, suffix: string) =>
  fetchMock.mock.calls
    .filter(([url, init]) => init?.method === method && (url as string).endsWith(suffix))
    .map(([, init]) => (init?.body ? (JSON.parse(init.body as string) as unknown) : null));

// A tab with something to do carries a count, so its name is "Validation 1".
const openTab = (name: string) =>
  fireEvent.mouseDown(screen.getByRole('tab', { name: new RegExp(`^${name}( \\d+)?$`) }));

afterEach(resetApp);

describe('checks written when processing ends', () => {
  // Regression (found by the E2E run): a Validation tab opened while the invoice
  // was still processing kept saying "Not validated yet" after processing succeeded.
  it('refetches validation and duplicates when the processing status changes', async () => {
    const fetchMock = stubApi({
      '/invoices/inv1/validation': () => json(200, { data: validation }),
      '/invoices/inv1/duplicates': () => json(200, { data: [match] }),
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { rerender } = renderHook(
      ({ status }: { status: ProcessingStatus }) => ({
        validation: useValidation('inv1', status),
        duplicates: useDuplicates('inv1', status),
      }),
      { wrapper, initialProps: { status: 'PROCESSING' as ProcessingStatus } },
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    rerender({ status: 'SUCCEEDED' });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
  });
});

describe('corrections', () => {
  it('asks why a mandatory value changes, then sends it with the version', async () => {
    const fetchMock = await open();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Total' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Total' }), {
      target: { value: '100.00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Say why this value is changed')).toBeDefined();
    expect(sent(fetchMock, 'PATCH', '/invoices/inv1')).toEqual([]);

    fireEvent.change(screen.getByRole('textbox', { name: 'Reason (required)' }), {
      target: { value: 'misread' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(sent(fetchMock, 'PATCH', '/invoices/inv1')).toEqual([
        { version: 4, fields: [{ fieldKey: 'amount.total', value: '100.00', reason: 'misread' }] },
      ]),
    );
  });

  it('shows missing mandatory fields, with the failed rule under Validation only', async () => {
    await open();

    expect(screen.getByRole('button', { name: 'Edit Invoice number' })).toBeDefined();
    // One source: a failed rule is not repeated on the field it is about.
    const financial = screen.getByRole('region', { name: 'Financial' });
    expect(within(financial).queryByText(/F005: Total does not match/)).toBeNull();
    openTab('Validation');
    expect(await screen.findByText(/Total does not match/)).toBeDefined();
  });

  it('offers every absent field by its own name, tax rates included', async () => {
    await open();

    const select = screen.getByRole('combobox', { name: 'Add a missing field' });
    const options = within(select).getAllByRole<HTMLOptionElement>('option');
    expect(options.find((o) => o.value === 'tax.cgst.rate')?.textContent).toBe('CGST rate');
    expect(options.some((o) => o.value === 'amount.total')).toBe(false);
  });

  it('refuses a number the API would not take', async () => {
    await open();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Total' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Total' }), {
      target: { value: '1,00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/at most 2 decimal places/)).toBeDefined();
  });

  it('sends the whole line list after an edit', async () => {
    const fetchMock = await open();
    openTab('Line items');

    fireEvent.click(await screen.findByRole('button', { name: 'Edit line items' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add line' }));
    const second = screen.getByRole('group', { name: 'Line 2' });
    fireEvent.change(within(second).getByRole('textbox', { name: 'Description' }), {
      target: { value: 'Ink' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save lines' }));

    await waitFor(() => expect(sent(fetchMock, 'PATCH', '/invoices/inv1')).toHaveLength(1));
    expect(sent(fetchMock, 'PATCH', '/invoices/inv1')[0]).toMatchObject({
      version: 4,
      lineItems: [
        { id: extraction.lineItems[0].id, description: 'Paper', lineTotal: '100.00' },
        { description: 'Ink', quantity: null },
      ],
    });
  });

  it('offers no editing without the permission or once approved', async () => {
    await open(invoice(), ['invoice.view']);
    expect(screen.queryByRole('button', { name: 'Edit Total' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Submit for approval' })).toBeNull();
    resetApp();
    document.body.innerHTML = '';

    await open(invoice({ approvalStatus: 'APPROVED' }));
    expect(screen.queryByRole('button', { name: 'Edit Total' })).toBeNull();
  });
});

describe('validation, duplicates and submission', () => {
  it('shows expected against actual and turns to the field', async () => {
    await open();
    openTab('Validation');

    expect(await screen.findByText('Expected 100.00 · Actual 175.00')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Show Total' }));

    expect(await screen.findByRole('region', { name: 'Financial' })).toBeDefined();
  });

  it('compares the two invoices and records the decision', async () => {
    const fetchMock = await open();
    openTab('Duplicates');

    expect(await screen.findByText('Same vendor and invoice number')).toBeDefined();
    expect(screen.getByRole('cell', { name: 'older.pdf' })).toBeDefined();
    expect(screen.getByText(/Duplicate of older\.pdf/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Not a duplicate' }));

    await waitFor(() =>
      expect(sent(fetchMock, 'POST', '/duplicates/d1/decision')).toEqual([
        { decision: 'DISMISSED' },
      ]),
    );
  });

  it('submits for approval', async () => {
    const fetchMock = await open();

    fireEvent.click(screen.getByRole('button', { name: 'Submit for approval' }));

    await waitFor(() => expect(sent(fetchMock, 'POST', '/invoices/inv1/submit')).toHaveLength(1));
  });

  it('does not offer to submit an invalid invoice', async () => {
    await open(invoice({ validationStatus: 'INVALID' }));

    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Submit for approval' });
    expect(button.disabled).toBe(true);
    // The reason is said once, above the tabs, and again as the button's tooltip.
    expect(screen.getAllByText('Fix the validation errors before submitting.')).toHaveLength(1);
    expect(button.title).toBe('Fix the validation errors before submitting.');
  });
});

const mandatory = (fieldKey: string, value: string): ExtractedField => ({
  ...total,
  id: `f-${fieldKey}`,
  fieldKey,
  group: fieldKey === 'amount.total' ? 'Financial' : 'Invoice',
  currentValue: value,
});

const complete: Extraction = {
  ...extraction,
  fields: [
    mandatory('invoice.number', 'INV-7'),
    mandatory('invoice.date', '2026-11-01'),
    mandatory('vendor.name', 'Acme'),
    mandatory('invoice.currency', 'USD'),
    mandatory('amount.total', '175.00'),
  ],
};

const tabSelected = (name: string) =>
  screen
    .getByRole('tab', { name: new RegExp(`^${name}( \\d+)?$`) })
    .getAttribute('aria-selected') === 'true';

describe('attention summary and tab counts', () => {
  it('counts what needs attention without repeating any issue', async () => {
    await open();

    const summary = await screen.findByRole('region', { name: 'Needs attention' });
    expect(within(summary).getByText('1 error')).toBeDefined();
    expect(within(summary).getByText('1 possible duplicate awaits a decision')).toBeDefined();
    // The issue itself is written out in the Validation tab only.
    expect(within(summary).queryByText(/F005|Total does not match/)).toBeNull();
    expect(within(summary).queryByText(/was not read|needs review/)).toBeNull();
    expect(screen.getByRole('tab', { name: 'Validation 1' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Duplicates 1' })).toBeDefined();
  });

  it('opens the tab that deals with each kind of item', async () => {
    await open();
    const summary = await screen.findByRole('region', { name: 'Needs attention' });

    fireEvent.click(within(summary).getByRole('button', { name: 'Open Duplicates' }));
    expect(tabSelected('Duplicates')).toBe(true);

    fireEvent.click(within(summary).getByRole('button', { name: 'Open Validation' }));
    expect(tabSelected('Validation')).toBe(true);
  });

  it('says nothing needs attention only when nothing does', async () => {
    await open(invoice({ duplicates: { pending: 0, confirmed: 0, copies: 0 } }), undefined, {
      extraction: complete,
      validation: { latest: null, history: [] },
      duplicates: [],
    });

    expect(await screen.findByText('Nothing needs attention')).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Validation' })).toBeDefined();
  });
});

describe('marking extracted fields as reviewed', () => {
  const r001 = (fieldKey: string) => ({
    code: 'R001',
    severity: 'WARNING' as const,
    status: 'FAILED' as const,
    message: `${fieldKey}: the reading is flagged for review`,
    fieldKey,
  });
  const flagged = (...keys: string[]): Validation => ({
    ...validation,
    latest: { ...validation.latest!, results: [...validation.latest!.results, ...keys.map(r001)] },
  });
  const flaggedTotal: ExtractedField = { ...total, reviewRequired: true, confidence: 40 };
  const withFlaggedTotal: Extraction = { ...extraction, fields: [flaggedTotal] };

  it('keeps every warning out of the field rows and puts it under Validation', async () => {
    await open(invoice(), undefined, {
      extraction: withFlaggedTotal,
      validation: flagged('amount.total'),
    });

    const financial = screen.getByRole('region', { name: 'Financial' });
    expect(within(financial).queryByText(/flagged for review/)).toBeNull();
    expect(within(financial).queryByText('Needs review')).toBeNull();
    openTab('Validation');
    expect(await screen.findByText(/amount.total: the reading is flagged for review/)).toBeDefined();
  });

  it('offers one button, counted from the validation results', async () => {
    await open(invoice(), undefined, {
      extraction: withFlaggedTotal,
      validation: flagged('amount.total', 'invoice.number'),
    });

    expect(screen.getAllByRole('button', { name: 'Mark as reviewed' })).toHaveLength(1);
    expect(screen.getByText(/2 readings are waiting for review/)).toBeDefined();
  });

  it('sends the version, then the warning leaves both tabs and the attention list', async () => {
    let current = flagged('amount.total');
    const fetchMock = await open(invoice(), undefined, {
      extraction: withFlaggedTotal,
      validation: () => current,
      review: () => {
        current = validation; // the checks ran again without the review warning
        return reviewed();
      },
    });
    const summary = await screen.findByRole('region', { name: 'Needs attention' });
    expect(within(summary).getByText('1 warning')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Mark as reviewed' }));

    await waitFor(() =>
      expect(sent(fetchMock, 'POST', '/invoices/inv1/fields/review')).toEqual([{ version: 4 }]),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Mark as reviewed' })).toBeNull(),
    );
    expect(within(summary).queryByText(/warning/)).toBeNull();
    // The unrelated failure is still there.
    expect(within(summary).getByText('1 error')).toBeDefined();
    openTab('Validation');
    expect(screen.queryByText(/amount.total: the reading is flagged/)).toBeNull();
  });

  it('has no button when nothing is flagged', async () => {
    await open();

    expect(screen.queryByRole('button', { name: 'Mark as reviewed' })).toBeNull();
  });

  it('has no button for a person who may not correct', async () => {
    await open(invoice(), ['invoice.view'], {
      extraction: withFlaggedTotal,
      validation: flagged('amount.total'),
    });

    expect(screen.queryByRole('button', { name: 'Mark as reviewed' })).toBeNull();
  });

  it('shows who reviewed a field and when', async () => {
    const done: ExtractedField = {
      ...flaggedTotal,
      reviewRequired: false,
      reviewedAt: '2026-12-23T10:30:00.000Z',
      reviewedBy: 'Asha Rao',
    };
    await open(invoice(), undefined, { extraction: { ...extraction, fields: [done] } });

    const financial = screen.getByRole('region', { name: 'Financial' });
    expect(within(financial).getByText(/Reviewed by Asha Rao on/)).toBeDefined();
  });
});
