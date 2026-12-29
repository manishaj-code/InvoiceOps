import { Callout } from '@/components/app/Callout';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/services/api';

/** A list could not be loaded: what happened, the request ID for support, and a retry. */
export function LoadError({
  title,
  error,
  onRetry,
  hint,
}: {
  title: string;
  error: Error;
  onRetry: () => void;
  /** Reassurance under the message, such as "Your filters are preserved." */
  hint?: string;
}) {
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  return (
    <Callout tone="danger" title={title}>
      <p>{error.message}</p>
      {hint && <p className="mt-1">{hint}</p>}
      {requestId && <p className="mt-1 text-xs">Request ID: {requestId}</p>}
      <Button className="mt-2" variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </Callout>
  );
}