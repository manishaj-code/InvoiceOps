import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tokenStore } from '@/services/token';
import { json, profile, renderRoutes as renderAt, resetApp, stubApi } from '@/test-utils';
import type { Capability } from '@/types/auth';

const heading = async () => (await screen.findByRole('heading', { level: 1 })).textContent;

function signedIn(capabilities: Capability[], isDemo = true) {
  tokenStore.set('jwt');
  return stubApi({ '/auth/me': () => json(200, { data: profile(capabilities, isDemo) }) });
}

afterEach(resetApp);

describe('routes', () => {
  it('sends an anonymous visitor to sign in without calling the API', async () => {
    const fetchMock = stubApi({});
    const router = renderAt('/invoices');

    expect(await heading()).toBe('Sign in');
    expect(router.state.location.pathname).toBe('/login');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signs in and returns to the requested screen', async () => {
    stubApi({
      '/auth/login': () =>
        json(200, {
          data: { ...profile(['invoice.view']), accessToken: 'jwt', tokenType: 'Bearer' },
        }),
      '/auth/me': () => json(200, { data: profile(['invoice.view']) }),
    });
    const router = renderAt('/invoices');

    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'user@demo.invoiceops.test' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-value' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/invoices'));
    expect(await heading()).toBe('Invoices');
    expect(tokenStore.get()).toBe('jwt');
  });

  it('validates the form and shows the API failure message', async () => {
    const fetchMock = stubApi({
      '/auth/login': () =>
        json(401, { error: { code: 'UNAUTHENTICATED', message: 'Invalid email or password' } }),
    });
    renderAt('/login');

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Invalid email or password');
  });

  it('returns to sign in when the API rejects the stored token', async () => {
    tokenStore.set('expired');
    stubApi({
      '/auth/me': () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in again' } }),
    });
    renderAt('/');

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(tokenStore.get()).toBeNull();
  });

  it('keeps the session and offers a retry when the API is unreachable', async () => {
    tokenStore.set('jwt');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    renderAt('/');

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(tokenStore.get()).toBe('jwt');
  });

  it('shows only permitted navigation and the demo banner', async () => {
    signedIn(['dashboard.view', 'invoice.view']);
    renderAt('/');

    expect(await heading()).toBe('Dashboard');
    expect(screen.getByRole('note').textContent).toContain('Demo data');
    const links = screen.getAllByRole('link').map((link) => link.textContent);
    // Skip link, then the permitted sidebar entries; the profile moved to the user menu.
    expect(links).toEqual(['Skip to main content', 'Dashboard', 'Daily Operations', 'Invoices', 'Review queue']);
  });

  it('omits the banner outside demo organizations', async () => {
    signedIn(['dashboard.view'], false);
    renderAt('/');

    expect(await heading()).toBe('Dashboard');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it.each([
    ['/payments', 'Access denied'],
    ['/assistant', 'Access denied'],
    ['/settings/users', 'Access denied'],
    ['/settings/profile', 'Profile settings'],
    ['/nope', 'Page not found'],
  ])('renders %s as %s', async (path, title) => {
    signedIn(['dashboard.view']);
    renderAt(path);

    expect(await heading()).toBe(title);
  });
});
