import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { api } from '@/services/api';
import { tokenStore } from '@/services/token';
import type { LoginResult, Profile } from '@/types/auth';
import { AuthContext, type AuthContextValue, type AuthState } from './auth-context';
import type { LoginValues } from './login-schema';
import type { SignupRequest } from './signup-schema';

const ME_KEY = ['auth', 'me'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const token = useSyncExternalStore(tokenStore.subscribe, tokenStore.get);
  const me = useQuery({
    queryKey: ME_KEY,
    queryFn: ({ signal }) => api.get<Profile>('/auth/me', { signal }),
    enabled: token !== null,
  });

  // Nothing fetched for one session may be shown to the next.
  useEffect(() => {
    if (token === null) queryClient.removeQueries();
  }, [token, queryClient]);

  const startSession = useCallback(
    ({ accessToken, tokenType, ...profile }: LoginResult) => {
      void tokenType;
      queryClient.clear();
      queryClient.setQueryData<Profile>(ME_KEY, profile);
      tokenStore.set(accessToken);
    },
    [queryClient],
  );

  const login = useCallback(
    async (values: LoginValues) =>
      startSession(await api.post<LoginResult>('/auth/login', values)),
    [startSession],
  );

  const signup = useCallback(
    async (values: SignupRequest) =>
      startSession(await api.post<LoginResult>('/auth/signup', values)),
    [startSession],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Sign-out must work offline: the server only records it.
    } finally {
      tokenStore.clear();
    }
  }, []);

  const { data, error, refetch } = me;
  const state = useMemo<AuthState>(() => {
    if (token === null) return { status: 'anonymous' };
    if (data) return { status: 'authenticated', profile: data };
    if (error) return { status: 'error', message: error.message, retry: () => void refetch() };
    return { status: 'loading' };
  }, [token, data, error, refetch]);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, login, signup, logout }),
    [state, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
