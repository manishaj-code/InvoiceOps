/**
 * Access-token storage. The token lives in sessionStorage so a reload keeps the
 * user signed in, but it ends with the browser tab (docs/20). Subscribers are
 * told when it changes, including when the API rejects it.
 */
const TOKEN_KEY = 'invoiceops.accessToken';
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const tokenStore = {
  get: (): string | null => sessionStorage.getItem(TOKEN_KEY),
  set: (token: string): void => {
    sessionStorage.setItem(TOKEN_KEY, token);
    notify();
  },
  clear: (): void => {
    sessionStorage.removeItem(TOKEN_KEY);
    notify();
  },
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
