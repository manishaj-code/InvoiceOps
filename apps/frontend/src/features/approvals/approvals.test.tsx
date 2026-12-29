import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { QueueRow } from '@/types/approvals';
import type { Capability, Profile } from '@/types/auth';
import type { InvoiceDetail } from '@/types/invoices';

vi.mock('@/components/document-viewer/DocumentViewer', () => ({
  DocumentViewer: () => <p>Viewer</p>,
}));

const APPROVER: Capability[] = ['invoice.view', 'invoice.approve'];
const ADMIN: Capability[] = [...APPROVER, 'invoice.correct', 'invoice.reopen'];

const invoice = (over: Partial<InvoiceDetail> = {}): InvoiceDetail => ({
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
  validationStatus: 'VALID',
  providerMode: 'DEMO',
  document: null,
  counts: { fields: 1, lineItems: 1, approvals: 1 },
  version: 4,
  submittedById: 'someone-else',
  ...over,
});

const row: QueueRow = {
  ...invoice(),
  queue: 'approver',
  version: 4,
  validationStatus: 'VALID',
  submittedBy: { id: 'u2', name: 'Asha Accountant' },
  submittedAt: '2026-12-16T11:00:00.000Z',
};

const counts = () => json(200, { data: { approver: 2, accountant: null, total: 2 } });

const activity = [
  {
    id: 'a1',
    source: 'APPROVAL',
    action: 'REJECTED',
    actor: { id: 'u3', name: 'Ravi Approver' },
    comment: 'Wrong total',
    createdAt: '2026-12-16T11:00:00.000Z',
  },
];

async function open(
  detail = invoice(),
  capabilities = APPROVER,
  approve = () => json(200, { data: {} }),
  role: Profile['role'] = 'ADMIN',
) {
  const fetchMock = stubApi({
    '/approvals/count': counts,
    '/invoices/inv1/job': () =>
      json(200, { data: { processingStatus: 'SUCCEEDED', latest: null, attempts: [] } }),
    '/invoices/inv1/activity': () => json(200, { data: activity }),
    '/invoices/inv1/approve': approve,
    '/invoices/inv1/reject': () => json(200, { data: {} }),
    '/invoices/inv1/reopen': () => json(200, { data: {} }),
    '/invoices/inv1': () => json(200, { data: detail }),
  });
  renderApp('/invoices/inv1', capabilities, role);
  await screen.findByRole('heading', { level: 1, name: 'a.pdf' });
  return fetchMock;
}

type Mock = Awaited<ReturnType<typeof open>>;

const posted = (fetchMock: Mock, action: string) =>
  fetchMock.mock.calls
    .filter(([url]) => (url as string).endsWith(`/invoices/inv1/${action}`))
    .map(([, init]) => ({
      body: JSON.parse(init?.body as string) as unknown,
      key: new Headers(init?.headers).get('Idempotency-Key'),
    }));

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

/** The dialog's own confirm button, which shares its label with the page button. */
const confirm = (name: string) =>
  within(screen.getByRole('dialog')).getByRole<HTMLButtonElement>('button', { name });

afterEach(resetApp);

describe('decisions on the invoice page', () => {
  it('approves with the version on screen and an idempotency key', async () => {
    const fetchMock = await open();

    fireEvent.click(button('Approve'));
    fireEvent.click(confirm('Approve'));

    await waitFor(() => expect(posted(fetchMock, 'approve')).toHaveLength(1));
    const [sent] = posted(fetchMock, 'approve');
    expect(sent.body).toEqual({ version: 4 });
    expect(sent.key).toMatch(/^[0-9a-f]{32}$/);
  });

  it('names the invoice in the dialog and lets the user cancel', async () => {
    await open();

    fireEvent.click(button('Approve'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Approve INV-7?')).toBeDefined();
    expect(within(dialog).getByText(/Acme · \$175\.00\./)).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('will not reject without a reason', async () => {
    const fetchMock = await open();

    fireEvent.click(button('Reject'));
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

  it('closes the dialog when the server refuses', async () => {
    await open(invoice(), APPROVER, () =>
      json(422, {
        error: {
          code: 'SEGREGATION_OF_DUTIES',
          message: 'You submitted this invoice, so someone else must approve it',
        },
      }),
    );

    fireEvent.click(button('Approve'));
    fireEvent.click(confirm('Approve'));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('explains why an unsubmitted invoice cannot be decided', async () => {
    await open(invoice({ reviewStatus: 'NEEDS_REVIEW' }));

    expect(button('Approve').disabled).toBe(true);
    expect(button('Reject').disabled).toBe(true);
    expect(screen.getByText('Not yet submitted for approval.')).toBeDefined();
  });

  it('keeps a non-administrator from approving their own submission', async () => {
    const own = invoice({ submittedById: 'u1' });
    await open(own, APPROVER, undefined, 'APPROVER');

    expect(button('Approve').disabled).toBe(true);
    expect(button('Reject').disabled).toBe(false);
    expect(screen.getByText(/someone else must approve it/)).toBeDefined();
  });

  it('lets an administrator override, and says it is recorded', async () => {
    await open(invoice({ submittedById: 'u1' }));

    expect(button('Approve').disabled).toBe(false);
    expect(screen.getByText(/recorded as an administrator override/)).toBeDefined();
  });

  it('offers only reopening once approved, and needs a reason', async () => {
    const fetchMock = await open(invoice({ approvalStatus: 'APPROVED' }), ADMIN);

    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    fireEvent.click(button('Reopen'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'Vendor sent a credit note' },
    });
    fireEvent.click(confirm('Reopen'));

    await waitFor(() => expect(posted(fetchMock, 'reopen')).toHaveLength(1));
  });

  it('offers nothing to a user who cannot decide', async () => {
    await open(invoice(), ['invoice.view']);

    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull();
  });

  it('lists the approval history with actor and comment', async () => {
    await open();

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Activity' }));

    const history = await screen.findByRole('list', { name: 'Approval history' });
    expect(within(history).getByText('Wrong total')).toBeDefined();
    expect(within(history).getByText(/Ravi Approver/)).toBeDefined();
  });
});

describe('review queue', () => {
  function queue(capabilities: Capability[], path = '/reviews') {
    const fetchMock = stubApi({
      '/approvals/count': () => json(200, { data: { approver: 2, accountant: 3, total: 5 } }),
      '/approvals': () =>
        json(200, { data: [row], meta: { page: 1, pageSize: 25, total: 1 } }),
    });
    renderApp(path, capabilities);
    return fetchMock;
  }

  const requested = (fetchMock: ReturnType<typeof queue>) =>
    fetchMock.mock.calls
      .map(([url]) => url as string)
      .filter((url) => url.includes('/approvals?'))
      .map((url) => new URL(url).searchParams.get('queue'));

  it('lists what waits for approval, with a badge on the menu', async () => {
    const fetchMock = queue(APPROVER);

    expect(await screen.findByRole('link', { name: 'INV-7' })).toBeDefined();
    expect(screen.getByRole('cell', { name: 'Asha Accountant' })).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Queue' })).toBeNull();
    expect(requested(fetchMock)).toEqual(['approver']);
    expect(await screen.findByRole('link', { name: /Review queue.*5 waiting/ })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Notifications: 5 waiting' })).toBeDefined();
  });

  it('lists each waiting queue in the bell menu with where it leads', async () => {
    queue(ADMIN);

    const bell = await screen.findByRole('button', { name: 'Notifications: 5 waiting' });
    fireEvent.keyDown(bell, { key: 'Enter' });

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Action required')).toBeDefined();
    expect(within(menu).getByText('5 items')).toBeDefined();
    const approver = within(menu).getByRole('menuitem', { name: /2 waiting for your approval/ });
    expect(approver.getAttribute('href')).toBe('/reviews?queue=approver');
    expect(within(approver).getByText('Open review queue')).toBeDefined();
    expect(within(menu).getByRole('menuitem', { name: /3 waiting for review/ })).toBeDefined();
  });

  it('lets a user who works both queues switch between them', async () => {
    const fetchMock = queue(ADMIN);

    fireEvent.click(await screen.findByRole('button', { name: 'Needs review (3)' }));

    await waitFor(() => expect(requested(fetchMock)).toContain('accountant'));
  });

  it('says so when the role works no queue', async () => {
    queue(['invoice.view']);

    expect(await screen.findByText('Your role does not work a review queue.')).toBeDefined();
  });
});
