import { Callout } from '@/components/app/Callout';
import { Button } from '@/components/ui/button';
import type { AuthFailure } from './auth-failure';

/** The failure under the form; Retry appears only when the API could not be reached. */
export function AuthFailureNotice({
  failure,
  onRetry,
}: {
  failure: AuthFailure;
  onRetry: () => void;
}) {
  return (
    <Callout tone="danger">
      <p>{failure.message}</p>
      {failure.retryable && (
        <Button className="mt-2" type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </Callout>
  );
}
