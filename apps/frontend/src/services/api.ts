/** Single HTTP entry point: attaches the token, unwraps the envelope, raises ApiError. */
import type { ErrorEnvelope, PageMeta, SuccessEnvelope } from '@/types/api';
import { tokenStore } from './token';

const BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api').replace(
  /\/+$/,
  '',
);

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | null | undefined>;
  signal?: AbortSignal;
  /** Sent as `Idempotency-Key` on approve / reject / allocate / confirm-match. */
  idempotencyKey?: string;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

function buildUrl(path: string, query: RequestOptions['query']): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return `${BASE_URL}${path}${search ? `?${search}` : ''}`;
}

function isErrorEnvelope(body: unknown): body is ErrorEnvelope {
  return typeof body === 'object' && body !== null && 'error' in body;
}

function isSuccessEnvelope<T>(body: unknown): body is SuccessEnvelope<T> {
  return typeof body === 'object' && body !== null && 'data' in body;
}

async function send<T>(
  method: Method,
  path: string,
  body: unknown,
  options: RequestOptions,
): Promise<SuccessEnvelope<T>> {
  const headers = new Headers({ Accept: 'application/json' });
  const token = tokenStore.get();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);

  // FormData sets its own multipart boundary, so Content-Type is only set for JSON.
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      signal: options.signal,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the InvoiceOps API');
  }

  const payload: unknown = await response.json().catch(() => null);
  return unwrap<T>(response.status, payload, token);
}

/** Shared by fetch and XHR: the success envelope, or an ApiError. */
function unwrap<T>(status: number, payload: unknown, token: string | null): SuccessEnvelope<T> {
  if (status < 200 || status >= 300) {
    // A late 401 for an older token must not end a newer session.
    if (status === 401 && token && tokenStore.get() === token) tokenStore.clear();
    if (isErrorEnvelope(payload)) {
      const { code, message, details, requestId } = payload.error;
      throw new ApiError(status, code, message, details, requestId);
    }
    throw new ApiError(status, 'UNEXPECTED_RESPONSE', `Request failed (${status})`);
  }

  if (!isSuccessEnvelope<T>(payload)) {
    throw new ApiError(status, 'UNEXPECTED_RESPONSE', 'The API returned an invalid response');
  }
  return payload;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Multipart POST over XHR, because fetch cannot report upload progress. */
function upload<T>(
  path: string,
  form: FormData,
  onProgress: (fraction: number) => void,
): Promise<T> {
  const token = tokenStore.get();
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', buildUrl(path, undefined));
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      try {
        resolve(unwrap<T>(xhr.status, parseJson(xhr.responseText), token).data);
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
    const unreachable = () =>
      reject(new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the InvoiceOps API'));
    xhr.onerror = unreachable;
    xhr.onabort = unreachable;
    xhr.send(form);
  });
}

/** A file response; errors still arrive in the JSON envelope. */
async function fetchFile(path: string, options: RequestOptions): Promise<Response> {
  const token = tokenStore.get();
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), { headers, signal: options.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the InvoiceOps API');
  }
  if (!response.ok) unwrap(response.status, await response.json().catch(() => null), token);
  return response;
}

const getBlob = async (path: string, options: RequestOptions = {}): Promise<Blob> =>
  (await fetchFile(path, options)).blob();

/** A download, with the name the server gave it in `Content-Disposition`. */
async function getFile(
  path: string,
  options: RequestOptions = {},
): Promise<{ blob: Blob; fileName: string | null }> {
  const response = await fetchFile(path, options);
  const disposition = response.headers.get('Content-Disposition') ?? '';
  return { blob: await response.blob(), fileName: /filename="([^"]+)"/.exec(disposition)?.[1] ?? null };
}

export const api = {
  upload,
  getBlob,
  getFile,

  get: async <T>(path: string, options: RequestOptions = {}): Promise<T> =>
    (await send<T>('GET', path, undefined, options)).data,

  getPage: async <T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<{ data: T[]; meta: PageMeta }> => {
    const { data, meta } = await send<T[]>('GET', path, undefined, options);
    if (!meta) throw new ApiError(200, 'UNEXPECTED_RESPONSE', 'The API returned no page details');
    return { data, meta };
  },

  /** One object whose inner list is paged, such as a statement's transactions. */
  getWithMeta: async <T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<{ data: T; meta: PageMeta }> => {
    const { data, meta } = await send<T>('GET', path, undefined, options);
    if (!meta) throw new ApiError(200, 'UNEXPECTED_RESPONSE', 'The API returned no page details');
    return { data, meta };
  },

  post: async <T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> =>
    (await send<T>('POST', path, body, options)).data,

  put: async <T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> =>
    (await send<T>('PUT', path, body, options)).data,

  patch: async <T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> =>
    (await send<T>('PATCH', path, body, options)).data,

  delete: async <T>(path: string, options: RequestOptions = {}): Promise<T> =>
    (await send<T>('DELETE', path, undefined, options)).data,
};
