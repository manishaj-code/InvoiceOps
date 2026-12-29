/** The server switch is off: the UI offers nothing about email intake (contracts §18). */
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tokenStore } from '@/services/token';
import { json, profile, renderRoutes, resetApp } from '@/test-utils';

const emptyList = { data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } };

function renderOff(path: string) {
  const me = profile(['invoice.view', 'invoice.upload', 'org.manage'], false, 'ADMIN', {
    emailIntake: false,
  });
  const fetchMock = vi.fn<typeof fetch>((input) =>
    Promise.resolve(
      (input as string).endsWith('/auth/me')
        ? json(200, { data: me })
        : json(200, emptyList),
    ),
  );
  tokenStore.set('jwt');
  vi.stubGlobal('fetch', fetchMock);
  renderRoutes(path);
  return fetchMock;
}

const emailCalls = (fetchMock: ReturnType<typeof renderOff>) =>
  fetchMock.mock.calls.filter(([input]) => (input as string).includes('email-intake'));

describe('email intake switched off', () => {
  afterEach(resetApp);

  it.each(['/invoices/email', '/settings/email-intake'])('has no screen at %s', async (path) => {
    const fetchMock = renderOff(path);

    expect(await screen.findByRole('heading', { name: /not found/i })).toBeDefined();
    expect(emailCalls(fetchMock)).toHaveLength(0);
  });

  it('offers no way in from the invoice list', async () => {
    renderOff('/invoices');

    expect(await screen.findByRole('heading', { name: 'Invoices' })).toBeDefined();
    expect(screen.queryByRole('link', { name: /email/i })).toBeNull();
  });
});
