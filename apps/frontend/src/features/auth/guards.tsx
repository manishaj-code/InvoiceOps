import { Navigate, Outlet, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { StatusScreen } from '@/components/StatusScreen';
import { ShellSkeleton } from '@/layouts/ShellSkeleton';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import type { Capability } from '@/types/auth';
import { useAuth, useEmailIntake, usePermission } from './auth-context';

export function RequireAuth() {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'anonymous') {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  if (auth.status === 'loading') {
    return <ShellSkeleton />;
  }
  if (auth.status === 'error') {
    return (
      <StatusScreen title="Cannot load your account" message={auth.message}>
        <Button onClick={auth.retry}>Try again</Button>
        <Button variant="outline" onClick={() => void auth.logout()}>
          Sign out
        </Button>
      </StatusScreen>
    );
  }
  return <Outlet />;
}

export function RequireCapability({ capability }: { capability: Capability }) {
  return usePermission(capability) ? <Outlet /> : <ForbiddenPage />;
}

/** With email intake off its screens do not exist, whoever asks. */
export function RequireEmailIntake() {
  return useEmailIntake() ? <Outlet /> : <NotFoundPage />;
}
