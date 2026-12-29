import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { EmailMessageView, EmailSettingsView } from '@/types/email';
import { parseSenders, settingsBody } from './schema';

const BASE = '/organization/email-intake';

const notSetUp: EmailSettingsView = {
  available: true,
  status: 'NOT_SET_UP',
  enabled: false,
  tested: false,
  testedAt: null,
  lastCheckAt: null,
  lastSuccessAt: null,
  lastError: null,
  settings: null,
};

const ready: EmailSettingsView = {
  ...notSetUp,
  status: 'READY_OFF',
  tested: true,
  testedAt: '2026-12-28T10:00:00.000Z',
  lastSuccessAt: '2026-12-28T10:00:00.000Z',
  settings: {
    host: 'imap.example.com',
    port: 993,
    security: 'TLS',
    emailAddress: 'invoices@example.com',
    folder: 'INBOX',
    intervalMinutes: 15,
    allowedSenders: ['@vendor.test'],
    hasPassword: true,
  },
};

const held: EmailMessageView = {
  id: 'm1',
  sender: 'stranger@other.test',
  subject: 'Invoice 42',
  receivedAt: '2026-12-28T09:00:00.000Z',
  status: 'HELD',
  reason: 'The sender is not on the allowed list',
  attempts: 0,
  decidedAt: null,
  attachments: [
    {
      id: 'a1',
      fileName: 'inv-42.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      status: 'STORED',
      reason: null,
      invoiceId: null,
    },
  ],
};

const view = (data: EmailSettingsView) => () => json(200, { data });
const messages = (items: EmailMessageView[]) => () =>
  json(200, { data: items, meta: { page: 1, pageSize: 20, total: items.length } });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

afterEach(resetApp);

describe('mail settings form', () => {
  it('lower-cases senders, drops repeats and leaves a blank password out', () => {
    expect(parseSenders(' A@x.test,\n@Vendor.test\n\na@x.test')).toEqual([
      'a@x.test',
      '@vendor.test',
    ]);
    const body = settingsBody({
      host: 'h',
      port: '143',
      security: 'STARTTLS',
      emailAddress: 'a@x.test',
      password: '',
      folder: 'INBOX',
      intervalMinutes: 15,
      allowedSenders: '',
    });
    expect(body).not.toHaveProperty('password');
    expect(body.port).toBe(143);
  });

  it('requires a password for a new mailbox, then saves it', async () => {
    let sent: Record<string, unknown> | undefined;
    stubApi({
      [BASE]: (init) => {
        if (init?.method !== 'PUT') return json(200, { data: notSetUp });
        sent = JSON.parse(init.body as string) as Record<string, unknown>;
        return json(200, { data: { ...ready, status: 'NOT_SET_UP', tested: false } });
      },
    });
    renderApp('/settings/email-intake', ['email.manage']);
    await screen.findByLabelText('IMAP server');
    expect(button('Test connection').disabled).toBe(true);
    expect(button('Turn intake on').disabled).toBe(true);

    type('IMAP server', 'imap.example.com');
    type('Email address', 'invoices@example.com');
    type('Allowed senders', '@vendor.test');
    fireEvent.click(button('Save settings'));
    expect(await screen.findByText('Enter the password or app password')).toBeTruthy();
    expect(sent).toBeUndefined();

    type('Password', 'app-password');
    fireEvent.click(button('Save settings'));
    await waitFor(() => expect(sent).toBeDefined());
    expect(sent).toEqual({
      host: 'imap.example.com',
      port: 993,
      security: 'TLS',
      emailAddress: 'invoices@example.com',
      password: 'app-password',
      folder: 'INBOX',
      intervalMinutes: 15,
      allowedSenders: ['@vendor.test'],
    });
  });

  it('turns a tested mailbox on, and waits while there are unsaved changes', async () => {
    let enabled: unknown;
    stubApi({
      [BASE]: view(ready),
      [`${BASE}/enabled`]: (init) => {
        enabled = JSON.parse(init?.body as string);
        return json(200, { data: { ...ready, status: 'ON', enabled: true } });
      },
    });
    renderApp('/settings/email-intake', ['email.manage']);
    await screen.findByText('Ready, off');

    type('Folder', 'Invoices');
    await waitFor(() => expect(button('Turn intake on').disabled).toBe(true));
    fireEvent.click(button('Discard'));
    await waitFor(() => expect(button('Turn intake on').disabled).toBe(false));

    fireEvent.click(button('Turn intake on'));
    await waitFor(() => expect(enabled).toEqual({ enabled: true }));
  });

  it('shows why the last connection failed, and when the server has no key', async () => {
    stubApi({
      [BASE]: view({
        ...ready,
        available: false,
        status: 'ERROR',
        lastError: 'The mail server refused the sign-in',
      }),
    });
    renderApp('/settings/email-intake', ['email.manage']);
    expect(await screen.findByText('The mail server refused the sign-in')).toBeTruthy();
    expect(screen.getByText('Email intake is not configured on this server')).toBeTruthy();
    expect(button('Test connection').disabled).toBe(true);
  });

  it('is not available without email.manage', async () => {
    stubApi({ [BASE]: view(ready) });
    renderApp('/settings/email-intake', ['invoice.upload']);
    expect(await screen.findByText(/do not have access|not allowed|permission/i)).toBeTruthy();
    expect(screen.queryByLabelText('IMAP server')).toBeNull();
  });
});

describe('email imports', () => {
  it('releases a held email', async () => {
    let released = false;
    stubApi({
      '/email-intake/messages': messages([held]),
      '/m1/release': () => {
        released = true;
        return json(200, { data: { ...held, status: 'IMPORTED' } });
      },
    });
    renderApp('/invoices/email?status=HELD', ['invoice.upload']);
    expect(await screen.findByText('inv-42.pdf')).toBeTruthy();
    expect(screen.getByText('The sender is not on the allowed list')).toBeTruthy();
    fireEvent.click(button('Import: Invoice 42'));
    await waitFor(() => expect(released).toBe(true));
  });

  it('lets an admin check the mailbox from the list while intake is on', async () => {
    let checked = false;
    const on = { ...ready, status: 'ON' as const, enabled: true };
    stubApi({
      '/email-intake/messages': messages([]),
      [BASE]: view(on),
      [`${BASE}/check`]: () => {
        checked = true;
        const result = { imported: 1, held: 0, failed: 0, ignored: 0, pending: 0 };
        return json(200, { data: { ...on, result } });
      },
    });
    renderApp('/invoices/email', ['invoice.upload', 'email.manage']);
    fireEvent.click(await screen.findByRole('button', { name: 'Check now' }));
    await waitFor(() => expect(checked).toBe(true));
  });

  it('offers no mailbox check without email.manage', async () => {
    stubApi({ '/email-intake/messages': messages([held]) });
    renderApp('/invoices/email?status=HELD', ['invoice.upload']);
    await screen.findByText('inv-42.pdf');
    expect(screen.queryByRole('button', { name: 'Check now' })).toBeNull();
  });

  it('asks before rejecting', async () => {
    let rejected = false;
    stubApi({
      '/email-intake/messages': messages([held]),
      '/m1/reject': () => {
        rejected = true;
        return json(200, { data: { ...held, status: 'REJECTED' } });
      },
    });
    renderApp('/invoices/email?status=HELD', ['invoice.upload']);
    await screen.findByText('inv-42.pdf');
    fireEvent.click(button('Reject: Invoice 42'));
    expect(rejected).toBe(false);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reject email' }));
    await waitFor(() => expect(rejected).toBe(true));
  });

  it('links an imported file to its invoice and offers no decision', async () => {
    stubApi({
      '/email-intake/messages': messages([
        {
          ...held,
          status: 'IMPORTED',
          reason: null,
          attachments: [{ ...held.attachments[0], status: 'IMPORTED', invoiceId: 'inv1' }],
        },
      ]),
    });
    renderApp('/invoices/email', ['invoice.upload']);
    const link = await screen.findByRole('link', { name: 'Open invoice for inv-42.pdf' });
    expect(link.getAttribute('href')).toBe('/invoices/inv1');
    expect(screen.queryByRole('button', { name: /Invoice 42/ })).toBeNull();
  });
});
