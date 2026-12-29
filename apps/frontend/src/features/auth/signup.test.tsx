import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { tokenStore } from '@/services/token';
import { json, profile, renderRoutes, resetApp, stubApi } from '@/test-utils';

afterEach(() => {
  cleanup();
  resetApp();
});

async function fill(confirm = 'Signup#Passw0rd') {
  await screen.findByLabelText('Your name');
  const values = {
    'Your name': 'Asha Rao',
    'Organization name': 'Acme Traders',
    Email: 'asha@acme.test',
    Password: 'Signup#Passw0rd',
    'Confirm password': confirm,
  };
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
}

describe('signup', () => {
  it('is reachable from the sign-in page', async () => {
    stubApi({});
    const router = renderRoutes('/login');

    fireEvent.click(await screen.findByRole('link', { name: 'Create an account' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/signup'));
  });

  it('sends the details, signs in and opens the dashboard', async () => {
    let sent: unknown;
    stubApi({
      '/auth/signup': (init) => {
        sent = JSON.parse(init?.body as string);
        return json(201, {
          data: { ...profile(['dashboard.view']), accessToken: 'jwt', tokenType: 'Bearer' },
        });
      },
    });
    const router = renderRoutes('/signup');

    await fill();

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(tokenStore.get()).toBe('jwt');
    expect(sent).toEqual({
      name: 'Asha Rao',
      organizationName: 'Acme Traders',
      email: 'asha@acme.test',
      password: 'Signup#Passw0rd',
    });
  });

  it('does not submit when the passwords differ', async () => {
    const fetchMock = stubApi({});
    renderRoutes('/signup');

    await fill('Different#Passw0rd');

    expect(await screen.findByText('The passwords do not match')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows why the server refused and stays on the form', async () => {
    stubApi({
      '/auth/signup': () =>
        json(409, { error: { code: 'CONFLICT', message: 'This email is already in use' } }),
    });
    const router = renderRoutes('/signup');

    await fill();

    // Shown beside the email field.
    const message = await screen.findByText('This email is already in use');
    expect(message.closest('form')).not.toBeNull();
    expect(router.state.location.pathname).toBe('/signup');
    expect(tokenStore.get()).toBeNull();
  });
});
