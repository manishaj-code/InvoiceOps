import { Landmark } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/app/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { ErrorState } from '@/components/QueryState';
import { CardGridSkeleton } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import { STATEMENTS_PAGE_SIZE, useReconOverview, useStatements } from './api';
import { KpiCards } from './KpiCards';
import { StatementCard } from './StatementCard';

/** The two ways bank rows get in: a file, or typed one at a time. */
function AddWays() {
  return (
    <>
      <Button asChild variant="outline">
        <Link to="/reconciliation/add">Add transaction</Link>
      </Button>
      <Button asChild>
        <Link to="/reconciliation/import">Upload statement</Link>
      </Button>
    </>
  );
}

export function ReconciliationPage() {
  const mayImport = usePermission('bank.import');
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Math.trunc(Number(search.get('page'))) || 1);
  const { data, error, refetch } = useStatements(page);
  const overview = useReconOverview();
  const { locale } = useProfile().organization;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reconciliation"
        description="Bank statements sorted newest first, imported from a file or entered by hand. Match statement lines against recorded payments."
      >
        {mayImport && <AddWays />}
      </PageHeader>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <CardGridSkeleton label="Loading statements" count={3} />
      ) : data.meta.total === 0 ? (
        <EmptyState
          icon={Landmark}
          title="No bank statements yet"
          description="Upload a CSV bank statement, or add bank transactions by hand, to match outgoing transfers against recorded payments and surface unmatched exceptions with explained reasons."
        >
          {mayImport && <AddWays />}
        </EmptyState>
      ) : (
        <>
          {overview.error ? (
            <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
          ) : (
            overview.data && <KpiCards summary={overview.data} locale={locale} />
          )}
          <ul aria-label="Bank statements" className="space-y-3">
            {data.data.map((statement) => (
              <StatementCard key={statement.id} statement={statement} />
            ))}
          </ul>
          <Pagination
            page={page}
            pageSize={STATEMENTS_PAGE_SIZE}
            total={data.meta.total}
            onPage={(next) => setSearch({ page: String(next) })}
          />
        </>
      )}
    </div>
  );
}
