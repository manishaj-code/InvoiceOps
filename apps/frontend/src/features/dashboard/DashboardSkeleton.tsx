import { ChartGridSkeleton, StatGridSkeleton } from '@/components/app/skeletons';

/** Four stat tiles, as in the loaded layout, so nothing jumps when data arrives. */
export function TilesSkeleton({ label }: { label: string }) {
  return <StatGridSkeleton label={label} />;
}

/** Four chart panels. */
export function ChartsSkeleton({ label }: { label: string }) {
  return <ChartGridSkeleton label={label} />;
}

export function DashboardSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-4">
      <StatGridSkeleton label={label} />
      <ChartGridSkeleton label="Loading charts" />
    </div>
  );
}
