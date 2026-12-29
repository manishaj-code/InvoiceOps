import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, renderRoutes, resetApp, stubApi } from '@/test-utils';

afterEach(() => {
  cleanup();
  resetApp();
});

describe('auth screens', () => {
  it('toggles password visibility without changing the value', async () => {
    stubApi({});
    renderRoutes('/login');
    const input = await screen.findByLabelText<HTMLInputElement>('Password');
    fireEvent.change(input, { target: { value: 'secret-value' } });

    expect(input.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));

    expect(input.type).toBe('text');
    expect(input.value).toBe('secret-value');
    expect(screen.getByRole('button', { name: 'Hide password' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('keeps the toggle out of the way of the form submit button', async () => {
    stubApi({});
    renderRoutes('/login');
    await screen.findByLabelText('Password');

    expect(screen.getByRole('button', { name: 'Show password' }).getAttribute('type')).toBe(
      'button',
    );
  });

  it('shows no forgot-password link (no such backend flow exists)', async () => {
    stubApi({});
    renderRoutes('/login');
    await screen.findByLabelText('Password');

    expect(screen.queryByText(/forgot/i)).toBeNull();
  });

  it('marks each sign-up password rule as it is met', async () => {
    stubApi({});
    renderRoutes('/signup');
    const rules = await screen.findByRole('list', { name: 'Password rules' });
    expect(rules.textContent).toContain('At least 10 characters(not yet)');
    expect(rules.textContent).toContain('Both passwords match(not yet)');

    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Signup#Passw0rd' } });
    expect(rules.textContent).toContain('At least 10 characters(done)');
    expect(rules.textContent).toContain('Both passwords match(not yet)');

    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'Signup#Passw0rd' },
    });
    expect(rules.textContent).toContain('Both passwords match(done)');
  });

  async function submitLogin() {
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'a@x.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-value' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  }

  it('offers Retry, and keeps the password, when the API cannot be reached', async () => {
    let attempts = 0;
    stubApi({
      '/auth/login': () => {
        attempts += 1;
        throw new TypeError('Failed to fetch');
      },
    });
    renderRoutes('/login');
    await submitLogin();

    expect((await screen.findByRole('alert')).textContent).toContain('Cannot reach the InvoiceOps API');
    expect(screen.getByLabelText<HTMLInputElement>('Password').value).toBe('secret-value');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(attempts).toBe(2));
  });

  it('words a throttled sign-in as a wait, with no Retry button', async () => {
    stubApi({
      '/auth/login': () =>
        json(429, { error: { code: 'RATE_LIMITED', message: 'ThrottlerException: Too Many Requests' } }),
    });
    renderRoutes('/login');
    await submitLogin();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many attempts. Please wait a few minutes before trying again.',
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('labels each sign-up toggle separately', async () => {
    stubApi({});
    renderRoutes('/signup');
    await screen.findByLabelText('Your name');

    expect(screen.getByRole('button', { name: 'Show password' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show confirm password' })).toBeTruthy();
  });
});
