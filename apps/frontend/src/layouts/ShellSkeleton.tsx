import { Skeleton } from '@/components/ui/skeleton';

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/**
 * Stand-in for the app shell while the signed-in account is being loaded: navy sidebar, top bar
 * and a content area, in the same sizes as `AppLayout`, so the real shell replaces it in place.
 * One `role="status"` region carries the announcement; the shapes are hidden from assistive tech.
 */
export function ShellSkeleton() {
  return (
    <div role="status" aria-label="Loading your account" aria-busy="true" className="flex min-h-screen">
      <div aria-hidden="true" className="contents">
        <aside className="hidden h-screen w-64 shrink-0 space-y-3 bg-sidebar p-3 lg:block">
          <Skeleton className="mb-6 h-8 w-36 bg-white/15" />
          {range(7).map((row) => (
            <Skeleton key={row} className="h-9 w-full bg-white/10" />
          ))}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-14 items-center justify-between border-b bg-card px-4 lg:px-6">
            <Skeleton className="h-4 w-32" />
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-40" />
              <Skeleton className="size-8 rounded-full" />
            </div>
          </div>
          <div className="space-y-4 p-4 lg:p-6">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
