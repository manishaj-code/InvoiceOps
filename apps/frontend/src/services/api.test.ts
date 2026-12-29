import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';
import { tokenStore } from './token';

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

describe('api', () => {
  it('unwraps data and sends the token, query and idempotency key', async () => {
    tokenStore.set('jwt-token');
    const fetchMock = stubFetch(200, { data: { id: '1' } });

    await expect(
      api.get('/invoices', { query: { page: 2, q: '', status: undefined }, idempotencyKey: 'k1' }),
    ).resolves.toEqual({ id: '1' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/invoices\?page=2$/);
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer jwt-token');
    expect(headers.get('Idempotency-Key')).toBe('k1');
  });

  it('returns page details for lists', async () => {
    const meta = { page: 1, pageSize: 25, total: 1 };
    stubFetch(200, { data: [{ id: '1' }], meta });

    await expect(api.getPage('/invoices')).resolves.toEqual({ data: [{ id: '1' }], meta });
  });

  it('does not set a content type for multipart uploads', async () => {
    const fetchMock = stubFetch(201, { data: {} });

    await api.post('/invoices/upload', new FormData());

    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).has('Content-Type')).toBe(false);
  });

  it('raises ApiError from the error envelope and drops the token on 401', async () => {
    tokenStore.set('expired');
    stubFetch(401, {
      error: { code: 'UNAUTHENTICATED', message: 'Sign in again', requestId: 'r1' },
    });

    const error = await api.get('/auth/me').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED', requestId: 'r1' });
    expect(tokenStore.get()).toBeNull();
  });

  it('reports non-JSON and unreachable responses without crashing', async () => {
    stubFetch(502, '<html>bad gateway</html>');
    await expect(api.get('/health')).rejects.toMatchObject({ code: 'UNEXPECTED_RESPONSE' });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(api.get('/health')).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });
});
