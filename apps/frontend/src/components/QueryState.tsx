import { Button } from '@/components/ui/button';
import { CardSkeleton } from '@/components/app/skeletons';

/** The default placeholder for a panel or tab; pages with a known layout use a matching skeleton. */
export function LoadingState({ label }: { label: string }) {
  return <CardSkeleton label={label} />;
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border p-4">
      <p className="text-destructive">{error.message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
