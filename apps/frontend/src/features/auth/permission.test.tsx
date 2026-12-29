import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import permissionsSource from '../../../../backend/src/common/permissions.ts?raw';
import { CAPABILITY_VALUES, type Profile } from '@/types/auth';
import { AuthContext, usePermission, type AuthContextValue } from './auth-context';

const actions = { login: vi.fn(), signup: vi.fn(), logout: vi.fn() };

function permissionFor(value: AuthContextValue) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
  return renderHook(() => usePermission('invoice.approve'), { wrapper }).result.current;
}

describe('usePermission', () => {
  const profile = { capabilities: ['invoice.approve'] } as Profile;

  it('follows the capabilities the API returned', () => {
    expect(permissionFor({ ...actions, status: 'authenticated', profile })).toBe(true);
    expect(
      permissionFor({
        ...actions,
        status: 'authenticated',
        profile: { ...profile, capabilities: [] },
      }),
    ).toBe(false);
  });

  it('denies everything while signed out', () => {
    expect(permissionFor({ ...actions, status: 'anonymous' })).toBe(false);
  });

  it('lists exactly the backend capabilities', () => {
    const backend = [...permissionsSource.matchAll(/^ {2}'([a-z]+\.[a-z]+)':/gm)].map((m) => m[1]);

    expect(backend).toEqual([...CAPABILITY_VALUES]);
  });
});
