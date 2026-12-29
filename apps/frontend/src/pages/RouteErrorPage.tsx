import { TriangleAlert } from 'lucide-react';
import { Link, useRouteError } from 'react-router';
import { StatusScreen } from '@/components/StatusScreen';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/services/api';

/** Technical details a support person can use: only what the server sent as safe to show. */
function ErrorDetails({ error }: { error: unknown }) {
  if (!(error instanceof ApiError)) return null;
  return (
    <>
      {error.requestId && <div>Request ID: {error.requestId}</div>}
      <div className="text-muted-foreground">
        HTTP {error.status} · {error.code}
      </div>
    </>
  );
}

/** Route error boundary. Stack traces and raw messages stay out of the UI. */
export function RouteErrorPage() {
  const error = useRouteError();
  const hasDetails = error instanceof ApiError;
  return (
    <StatusScreen
      icon={TriangleAlert}
      title="Something went wrong"
      message="An unexpected error prevented this view from loading."
      details={hasDetails ? <ErrorDetails error={error} /> : undefined}
    >
      <Button asChild>
        <Link to="/">Go to dashboard</Link>
      </Button>
      <Button variant="outline" onClick={() => window.location.reload()}>
        Reload
      </Button>
    </StatusScreen>
  );
}
