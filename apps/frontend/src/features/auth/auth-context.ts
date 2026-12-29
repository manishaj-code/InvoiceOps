import { createContext, useContext } from 'react';
import type { Capability, Profile } from '@/types/auth';
import type { LoginValues } from './login-schema';
import type { SignupRequest } from './signup-schema';

export type AuthState =
  | { status: 'anonymous' }
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'authenticated'; profile: Profile };

export type AuthContextValue = AuthState & {
  login: (values: LoginValues) => Promise<void>;
  signup: (values: SignupRequest) => Promise<void>;
  logout: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth requires AuthProvider');
  return value;
}

/** For screens rendered inside RequireAuth, where a profile always exists. */
export function useProfile(): Profile {
  const auth = useAuth();
  if (auth.status !== 'authenticated') throw new Error('useProfile requires a signed-in user');
  return auth.profile;
}

/** UI convenience only; the API enforces every permission itself. */
export function usePermission(capability: Capability): boolean {
  const auth = useAuth();
  return auth.status === 'authenticated' && auth.profile.capabilities.includes(capability);
}

/** False unless the server runs with ALLOW_EMAIL_INTAKE=yes; the API refuses regardless. */
export function useEmailIntake(): boolean {
  const auth = useAuth();
  return auth.status === 'authenticated' && auth.profile.features.emailIntake;
}
