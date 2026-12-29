import { ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState } from '@/components/QueryState';
import { useReviewCounts } from '@/features/approvals/api';
import { useProfile, usePermission } from '@/features/auth/auth-context';
import type { QueueCounts } from '@/types/approvals';
import type { DashboardFilterValues, DashboardSummary, DashboardTrends } from '@/types/dashboard';
import { useFilterOptions, useSummary, useTrends } from './api';
import { ChartsError } from './ChartsError';
import { ChartsSection } from './ChartsSection';
import { DashboardFilters } from './DashboardFilters';
import { ChartsSkeleton, DashboardSkeleton, TilesSkeleton } from './DashboardSkeleton';
import { hasFilters, useDashboardFilters } from './filter-params';
import { FirstRunCard } from './FirstRunCard';
import { KpiCards } from './KpiCards';
import { needsActionItems } from './needs-action';
import { NeedsActionRow } from './NeedsActionRow';
import { RecentInvoices } from './RecentInvoices';

/** What a section needs from a query; each section reads only its own. */
interface Part<T> {
  data: T | undefined;
  error: Error | null;
  refetch: () => unknown;
}

interface SectionsProps {
  filters: DashboardFilterValues;
  summary: Part<DashboardSummary>;
  trends: Part<DashboardTrends>;
  queues: QueueCounts | undefined;
  locale: string;
  showRecent: boolean;
}

/** One part failing leaves the others on screen, each with its own retry. */
function Sections({ filters, summary, trends, queues, locale, showRecent }: SectionsProps) {
  return (
    <>
      {summary.data ? (
        <>
          <NeedsActionRow items={needsActionItems(filters, summary.data, trends.data, queues)} />
          <KpiCards summary={summary.data} filters={filters} locale={locale} />
          {summary.data.totalInvoices === 0 && (
            <p role="status" className="rounded-lg border p-4 text-muted-foreground">
              No invoices match. Change the filters to see figures.
            </p>
          )}
        </>
      ) : summary.error ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : (
        <TilesSkeleton label="Loading key figures" />
      )}
      {trends.data ? (
        <ChartsSection trends={trends.data} filters={filters} />
      ) : trends.error ? (
        <ChartsError error={trends.error} onRetry={() => void trends.refetch()} />
      ) : (
        <ChartsSkeleton label="Loading charts" />
      )}
      {showRecent && <RecentInvoices filters={filters} />}
      {summary.data?.includesDemoData && (
        <p className="text-xs text-muted-foreground">
          These figures include demo seed records, which are fictional.
        </p>
      )}
    </>
  );
}

export function DashboardPage() {
  const { organization, role } = useProfile();
  const canSeeInvoices = usePermission('invoice.view');
  const [filters, setFilters] = useDashboardFilters();
  const options = useFilterOptions();
  const summary = useSummary(filters);
  const trends = useTrends(filters);
  const queues = useReviewCounts();

  const failedAll = Boolean(summary.error && trends.error && !summary.data && !trends.data);
  const loadingAll = !summary.data && !trends.data && !failedAll;
  const firstRun = summary.data?.totalInvoices === 0 && !hasFilters(filters);
  const updating =
    (summary.isFetching || trends.isFetching) && Boolean(summary.data || trends.data);

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard">
        {role === 'APPROVER' && (
          <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-info-soft px-2.5 text-xs font-medium text-info-ink">
            <ShieldCheck aria-hidden className="size-3.5" />
            Approver view
          </span>
        )}
        {updating && (
          <span role="status" className="text-xs text-muted-foreground">
            Updating…
          </span>
        )}
      </PageHeader>
      <DashboardFilters
        value={filters}
        vendors={options.data?.vendors ?? []}
        onChange={setFilters}
      />
      {failedAll && summary.error ? (
        <ErrorState
          error={summary.error}
          onRetry={() => {
            void summary.refetch();
            void trends.refetch();
          }}
        />
      ) : loadingAll ? (
        <DashboardSkeleton label="Loading dashboard" />
      ) : firstRun ? (
        <FirstRunCard />
      ) : (
        <Sections
          filters={filters}
          summary={summary}
          trends={trends}
          queues={queues.data}
          locale={organization.locale}
          showRecent={canSeeInvoices}
        />
      )}
    </div>
  );
}
