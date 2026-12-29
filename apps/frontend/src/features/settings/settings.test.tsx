import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';

const members = [
  { id: 'u1', email: 'me@x.test', name: 'Me', role: 'ADMIN', isActive: true, createdAt: '' },
  { id: 'u2', email: 'other@x.test', name: 'Other', role: 'APPROVER', isActive: true, createdAt: '' },
];
const page = () => json(200, { data: members, meta: { page: 1, pageSize: 25, total: 2 } });

const organization = {
  id: 'o1',
  name: 'Demo Org',
  baseCurrency: 'USD',
  locale: 'en-US',
  moneyScale: 2,
  roundingTolerance: '0.0100',
  confidenceHigh: 90,
  confidenceLow: 70,
  dateToleranceDays: 3,
  requireSegregation: true,
  requireLineItems: false,
  taxRegime: 'GENERIC',
  isDemo: true,
};

const sent = (init?: RequestInit) => JSON.parse(init?.body as string) as Record<string, unknown>;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(resetApp);

describe('user management', () => {
  it('validates and creates a user', async () => {
    let body: Record<string, unknown> | undefined;
    stubApi({
      '/users': (init) => {
        if (init?.method !== 'POST') return page();
        body = sent(init);
        return json(201, { data: members[1] });
      },
    });
    renderApp('/settings/users', ['user.manage']);
    await screen.findByText('other@x.test');

    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }));
    expect(await screen.findByText('Enter a valid email address')).toBeTruthy();
    expect(body).toBeUndefined();

    type('Email', 'new@x.test');
    type('Full name', 'New Person');
    type('Initial password', 'long-enough-1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(body).toEqual({
      email: 'new@x.test',
      name: 'New Person',
      role: 'ACCOUNTANT',
      password: 'long-enough-1',
    });
  });

  it('explains what each role can and cannot do below the user list', async () => {
    stubApi({ '/users': page });
    renderApp('/settings/users', ['user.manage']);
    const guide = await screen.findByRole('region', { name: 'What each role can do' });
    for (const text of [
      'Add users, change roles and deactivate users',
      'Approve or reject submitted invoices (a rejection needs a comment)',
      'Record payments and allocate them to invoices',
      'See or record payments, or use reconciliation',
    ]) {
      expect(within(guide).getByText(text)).toBeTruthy();
    }
    expect(within(guide).getAllByRole('article')).toHaveLength(3);
  });

  it('only sends the name when you edit yourself', async () => {
    let body: Record<string, unknown> | undefined;
    stubApi({
      '/users': page,
      '/users/u1': (init) => {
        body = sent(init);
        return json(200, { data: members[0] });
      },
    });
    renderApp('/settings/users', ['user.manage']);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Me' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Role').disabled).toBe(true);
    type('Full name', 'Renamed');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(body).toEqual({ name: 'Renamed' }));
  });

  it('cancels a dialog without sending anything', async () => {
    const fetchMock = stubApi({ '/users': page });
    renderApp('/settings/users', ['user.manage']);
    await screen.findByText('other@x.test');

    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
});

describe('organization settings', () => {
  it('saves numbers as numbers and checks the thresholds', async () => {
    let body: Record<string, unknown> | undefined;
    stubApi({
      '/organization': (init) => {
        if (init?.method === 'PATCH') body = sent(init);
        return json(200, { data: organization });
      },
    });
    renderApp('/settings/organization', ['org.manage']);
    await screen.findByLabelText('Base currency');
    const save = screen.getByRole('button', { name: 'Save settings' });

    type('Low confidence below (%)', '95');
    fireEvent.click(save);
    expect(await screen.findByText('Cannot be greater than the high threshold')).toBeTruthy();
    expect(body).toBeUndefined();

    type('Low confidence below (%)', '60');
    fireEvent.click(save);
    await waitFor(() => expect(body).toBeDefined());
    expect(body).toMatchObject({ confidenceLow: 60, roundingTolerance: '0.0100' });
    expect(body).not.toHaveProperty('name');
  });
});

describe('profile', () => {
  it('requires matching passwords and never sends the repeat', async () => {
    let body: Record<string, unknown> | undefined;
    stubApi({
      '/users/me': (init) => {
        body = sent(init);
        return json(200, { data: { id: 'u1' } });
      },
    });
    renderApp('/settings/profile', []);
    await screen.findByLabelText('Current password');

    const rules = screen.getByRole('list', { name: 'Password rules' });
    expect(within(rules).getByText('At least 10 characters').parentElement?.textContent).toContain('(not yet)');

    type('Current password', 'old-password');
    type('New password', 'new-password-1');
    type('Repeat new password', 'different');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('The passwords do not match')).toBeTruthy();
    expect(body).toBeUndefined();

    type('Repeat new password', 'new-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() =>
      expect(body).toEqual({ currentPassword: 'old-password', newPassword: 'new-password-1' }),
    );
  });
});

describe('settings layout', () => {
  it('lists only the sections the role may open', async () => {
    stubApi({ '/users': page });
    renderApp('/settings/users', ['user.manage']);
    await screen.findByText('other@x.test');

    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    expect(within(nav).getByRole('link', { name: 'Users' })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Profile' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'Organization' })).toBeNull();
  });

  it('shows an empty state when no user matches the search', async () => {
    stubApi({
      '/users': () => json(200, { data: [], meta: { page: 1, pageSize: 25, total: 0 } }),
    });
    renderApp('/settings/users', ['user.manage']);

    expect(await screen.findByText('No users match this search')).toBeTruthy();
  });
});

describe('organization form behaviour', () => {
  const open = () => {
    stubApi({ '/organization': () => json(200, { data: organization }) });
    renderApp('/settings/organization', ['org.manage']);
  };

  it('keeps Save disabled until something changes and restores values on Discard', async () => {
    open();
    const save = await screen.findByRole<HTMLButtonElement>('button', { name: 'Save settings' });
    expect(save.disabled).toBe(true);
    expect(screen.getByText('All changes saved')).toBeTruthy();

    type('Date tolerance (days)', '5');
    expect(save.disabled).toBe(false);
    expect(screen.getByText('Unsaved changes')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(save.disabled).toBe(true));
    expect(screen.getByLabelText<HTMLInputElement>('Date tolerance (days)').value).toBe('3');
  });

  it('explains the confidence thresholds as they are edited', async () => {
    open();
    await screen.findByLabelText('Base currency');
    const zones = screen.getByRole('list', { name: 'Confidence zones' });
    expect(within(zones).getByText('High: 90% and above')).toBeTruthy();

    type('High confidence from (%)', '85');
    expect(await within(zones).findByText('High: 85% and above')).toBeTruthy();
    expect(within(zones).getByText('Medium: 70% to below 85%')).toBeTruthy();
  });

  it('asks before leaving with unsaved changes', async () => {
    open();
    await screen.findByLabelText('Base currency');
    type('Date tolerance (days)', '5');

    fireEvent.click(screen.getByRole('link', { name: 'Profile' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Leave without saving?')).toBeTruthy();

    // Closing the dialog keeps the edit and the page.
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByLabelText<HTMLInputElement>('Date tolerance (days)').value).toBe('5');

    fireEvent.click(screen.getByRole('link', { name: 'Profile' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave page' }));
    expect(await screen.findByLabelText('Current password')).toBeTruthy();
  });
});