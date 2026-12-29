/** Renders the real router at a path, signed in, against a stubbed API. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { routes } from '@/routes/routes';
import { tokenStore } from '@/services/token';
import type { Capability, Profile } from '@/types/auth';

export const profile = (
  capabilities: Capability[],
  isDemo = true,
  role: Profile['role'] = 'ADMIN',
  features: Profile['features'] = { emailIntake: true },
): Profile => ({
  user: { id: 'u1', email: 'user@demo.invoiceops.test', name: 'Demo User' },
  organization: {
    id: 'o1',
    name: 'Demo Org',
    baseCurrency: 'USD',
    locale: 'en-US',
    moneyScale: 2,
    confidenceHigh: 90,
    confidenceLow: 70,
    isDemo,
    requireSegregation: true,
  },
  role,
  capabilities,
  features,
});

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

/** Handlers are matched on the path, ignoring the query string. */
export function stubApi(handlers: Record<string, (init?: RequestInit) => Response>) {
  const fetchMock = vi.fn<typeof fetch>((input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    const path = url.split('?')[0];
    const handler = Object.entries(handlers).find(([suffix]) => path.endsWith(suffix))?.[1];
    return Promise.resolve(handler ? handler(init) : json(404, {}));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export function renderRoutes(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}

/** Stub the API first; this adds `/auth/me` for the given capabilities. */
export function renderApp(path: string, capabilities: Capability[], role?: Profile['role']) {
  const handlers = globalThis.fetch;
  tokenStore.set('jwt');
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input, init) =>
      (input as string).endsWith('/auth/me')
        ? Promise.resolve(json(200, { data: profile(capabilities, true, role) }))
        : handlers(input, init),
    ),
  );
  return renderRoutes(path);
}

export function resetApp() {
  tokenStore.clear();
  vi.unstubAllGlobals();
}
