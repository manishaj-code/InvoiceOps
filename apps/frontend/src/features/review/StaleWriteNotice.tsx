/** Shown in an editor whose save was refused because the invoice changed meanwhile. */
import { Callout } from '@/components/app/Callout';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/services/api';

/** The correction route answers 409 CONFLICT when the version sent is no longer current. */
export const isStaleWrite = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 409 && error.code === 'CONFLICT';

export function StaleWriteNotice({ onClose }: { onClose: () => void }) {
  return (
    <Callout tone="warning" title="This invoice changed while you were editing">
      <p>
        Someone else saved a change first, and the latest values are now shown. Your entry was not
        saved. Close this editor and make the change again if it is still needed.
      </p>
      <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onClose}>
        Discard my edits
      </Button>
    </Callout>
  );
}
