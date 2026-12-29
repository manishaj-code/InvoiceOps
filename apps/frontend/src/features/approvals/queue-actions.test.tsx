import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { QueueRow } from '@/types/approvals';
import type { Capability, Profile } from '@/types/auth';
import { formatElapsed } from '@/utils/format';

vi.mock('@/components/document-viewer/DocumentViewer', () => ({
  DocumentViewer: () => <p>Viewer</p>,
}));

const APPROVER: Capability[] = ['invoice.view', 'invoice.approve'];
const ACCOUNTANT: Capability[] = ['invoice.view', 'invoice.correct'];

const row = (over: Partial<QueueRow> = {}): QueueRow => ({
  id: 'inv1',
  invoiceNumber: 'INV-7',
  vendor: { id: 'v1', name: 'Acme' },
  invoiceDate: '2026-11-01',
  dueDate: null,
  currency: 'USD',
  totalAmount: '175.00',
  processingStatus: 'SUCCEEDED',
  reviewStatus: 'REVIEWED',
  approvalStatus: 'PENDING',
  paymentStatus: 'UNPAID',
  displayStatus: 'NEEDS_REVIEW',
  fileName: 'a.pdf',
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 0, confirmed: 0, copies: 0 },
  isDemo: false,
  source: 'MANUAL',
  email: null,
  createdAt: '2026-12-16T10:00:00.000Z',
  queue: 'approver',
  version: 4,
  validationStatus: 'VALID',
  submittedBy: { id: 'someone-else', name: 'Asha Accountant' },
  submittedAt: '2026-12-16T11:00:00.000Z',
  ...over,
});

function queue(
  rows: QueueRow[],
  capabilities: Capability[] = APPROVER,
  role: Profile['role'] = 'APPROVER',
) {
  let decided = false;
  const fetchMock = stubApi({
    '/approvals/count': () => json(200, { data: { approver: rows.length, accountant: null, total: 1 } }),
    '/approvals': () =>
      json(200, {
        data: decided ? [] : rows,
        meta: { page: 1, pageSize: 25, total: decided ? 0 : rows.length },
      }),
    '/invoices/inv1/approve': () => {
      decided = true;
      return json(200, { data: {} });
    },
    '/invoices/inv1/reject': () => {
      decided = true;
      return json(200, { data: {} });
    },
    '/invoices/inv1/job': () =>
      json(200, { data: { processingStatus: 'SUCCEEDED', latest: null, attempts: [] } }),
    '/invoices/inv1/activity': () => json(200, { data: [] }),
    '/invoices/inv1/extraction': () =>
      json(200, { data: { fields: [], lineItems: [], provider: null } }),
    '/invoices/inv1': () =>
      json(200, {
        data: {
          ...rows[0],
          providerMode: 'DEMO',
          document: null,
          counts: { fields: 0, lineItems: 0, approvals: 1 },
          submittedById: rows[0]?.submittedBy?.id ?? null,
        },
      }),
  });
  renderApp('/reviews', capabilities, role);
  return fetchMock;
}

const posted = (fetchMock: ReturnType<typeof queue>, action: string) =>
  fetchMock.mock.calls
    .filter(([url]) => (url as string).endsWith(`/invoices/inv1/${action}`))
    .map(([, init]) => ({
      body: JSON.parse(init?.body as string) as unknown,
      key: new Headers(init?.headers).get('Idempotency-Key'),
    }));

const confirm = (name: string) =>
  within(screen.getByRole('dialog')).getByRole<HTMLButtonElement>('button', { name });

afterEach(resetApp);

describe('review queue empty and error states', () => {
  it('says what is empty and links to all invoices', async () => {
    queue([]);

    expect(await screen.findByText("You're all caught up")).toBeDefined();
    expect(screen.getByText('No invoices are waiting for your approval right now.')).toBeDefined();
    const link = screen.getByRole('link', { name: 'View all invoices' });
    expect(link.getAttribute('href')).toBe('/invoices');
  });

  it('shows a load failure with the request ID and a retry', async () => {
    stubApi({
      '/approvals/count': () => json(200, { data: { approver: 0, accountant: null, total: 0 } }),
      '/approvals': () =>
        json(504, {
          error: { code: 'TIMEOUT', message: 'The API did not respond in time.', requestId: 'req_8f92c1b4' },
        }),
    });
    renderApp('/reviews', APPROVER, 'APPROVER');

    expect(await screen.findByText('Could not load the review queue')).toBeDefined();
    expect(screen.getByText('Request ID: req_8f92c1b4')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDefined();
  });
});
describe('quick decisions in the review queue', () => {
  it('approves with the row version and an idempotency key, then the row leaves', async () => {
    const fetchMock = queue([row()]);

    fireEvent.click(await screen.findByRole('button', { name: 'Approve INV-7' }));
    fireEvent.click(confirm('Approve'));

    await waitFor(() => expect(posted(fetchMock, 'approve')).toHaveLength(1));
    const [sent] = posted(fetchMock, 'approve');
    expect(sent.body).toEqual({ version: 4 });
    expect(sent.key).toMatch(/^[0-9a-f]{32}$/);
    expect(await screen.findByText("You're all caught up")).toBeDefined();
    // The menu and bell badges come from the count, which is fetched again after a decision.
    const countCalls = fetchMock.mock.calls.filter(([url]) =>
      (url as string).includes('/approvals/count'),
    );
    expect(countCalls.length).toBeGreaterThan(1);
  });

  it('will not reject without a reason, and sends it trimmed', async () => {
    const fetchMock = queue([row()]);

    fireEvent.click(await screen.findByRole('button', { name: 'Reject INV-7' }));
    expect(confirm('Reject').disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox', { name: 'Reason' }), {
      target: { value: ' Wrong total ' },
    });
    fireEvent.click(confirm('Reject'));

    await waitFor(() =>
      expect(posted(fetchMock, 'reject').map((sent) => sent.body)).toEqual([
        { version: 4, comment: 'Wrong total' },
      ]),
    );
  });

  it('disables Approve, with the reason, for an invoice that fails validation', async () => {
    queue([row({ validationStatus: 'INVALID' })]);

    const approve = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Approve INV-7',
    });
    expect(approve.disabled).toBe(true);
    expect(approve.title).toBe('The invoice fails validation.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Reject INV-7' }).disabled).toBe(
      false,
    );
  });

  it("keeps a non-administrator from approving their own submission", async () => {
    // The test profile is user u1.
    queue([row({ submittedBy: { id: 'u1', name: 'Me' } })]);

    const approve = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Approve INV-7',
    });
    expect(approve.disabled).toBe(true);
    expect(approve.title).toMatch(/someone else must approve it/);
  });

  it('offers no decision buttons in the accountant queue', async () => {
    queue([row({ queue: 'accountant', reviewStatus: 'NEEDS_REVIEW', submittedBy: null, submittedAt: null })], ACCOUNTANT, 'ACCOUNTANT');

    expect(await screen.findByRole('link', { name: 'INV-7' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Approve INV-7' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Preview INV-7' })).toBeDefined();
  });

  it('previews the invoice summary beside the queue', async () => {
    queue([row()]);

    fireEvent.click(await screen.findByRole('button', { name: 'Preview INV-7' }));

    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByRole('region', { name: 'Invoice summary' })).toBeDefined();
    expect(within(sheet).getByRole('link', { name: 'Open full invoice' }).getAttribute('href')).toBe(
      '/invoices/inv1',
    );
  });
});

describe('formatElapsed', () => {
  const now = Date.parse('2026-12-18T12:00:00.000Z');
  it.each([
    ['2026-12-18T11:59:30.000Z', 'just now'],
    ['2026-12-18T11:15:00.000Z', '45 min'],
    ['2026-12-18T07:00:00.000Z', '5 h'],
    ['2026-12-17T11:00:00.000Z', '1 day'],
    ['2026-12-15T11:00:00.000Z', '3 days'],
    ['2026-12-19T11:00:00.000Z', 'just now'],
  ])('%s -> %s', (timestamp, expected) => {
    expect(formatElapsed(timestamp, now)).toBe(expected);
  });
});
