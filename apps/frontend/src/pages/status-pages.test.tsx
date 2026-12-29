import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/services/api';
import { ForbiddenPage } from './ForbiddenPage';
import { NotFoundPage } from './NotFoundPage';
import { RouteErrorPage } from './RouteErrorPage';

function Boom({ error }: { error: unknown }): never {
  throw error;
}

function renderRouteError(error: unknown) {
  // React logs the caught render error; the boundary is what is under test.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const router = createMemoryRouter([
    { path: '/', element: <Boom error={error} />, errorElement: <RouteErrorPage /> },
  ]);
  render(<RouterProvider router={router} />);
}

describe('status screens', () => {
  it('explains a missing page and links back to the dashboard', () => {
    const router = createMemoryRouter([{ path: '*', element: <NotFoundPage /> }]);
    render(<RouterProvider router={router} />);

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to dashboard' }).getAttribute('href')).toBe('/');
  });

  it('explains a role restriction', () => {
    const router = createMemoryRouter([{ path: '*', element: <ForbiddenPage /> }]);
    render(<RouterProvider router={router} />);

    expect(screen.getByRole('heading', { name: 'Access denied' })).toBeTruthy();
    expect(screen.getByText(/does not have permission/)).toBeTruthy();
  });

  it('shows the request id and status of a failed API call under technical details', () => {
    renderRouteError(new ApiError(500, 'INTERNAL', 'boom internals', undefined, 'req-42'));

    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.getByText('Technical details')).toBeTruthy();
    expect(screen.getByText('Request ID: req-42')).toBeTruthy();
    expect(screen.getByText(/HTTP 500/)).toBeTruthy();
    expect(screen.queryByText(/boom internals/)).toBeNull();
  });

  it('offers no technical details for an unknown error and never prints its message', () => {
    renderRouteError(new Error('secret stack message'));

    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.queryByText('Technical details')).toBeNull();
    expect(screen.queryByText(/secret stack message/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });
});

