/** Pick a report, filter it, preview it and download it. */
import { ArrowLeft, ChartColumn, Download, SearchX } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Callout } from '@/components/app/Callout';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadError } from '@/components/app/LoadError';
import { StatusChip } from '@/components/app/StatusChip';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { CardGridSkeleton } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import type { ReportInfo } from '@/types/reports';
import { REPORT_PAGE_SIZE, useReportCatalog, useReportExport, useReportPreview } from './api';
import { ReportCards } from './ReportCards';
import { reportDescription } from './report-descriptions';
import { ReportFilters } from './ReportFilters';
import { ReportTable, ReportTotals } from './ReportTable';

function Report({ report }: { report: ReportInfo }) {
  const { organization } = useProfile();
  const mayExport = usePermission('report.export');
  // The report, its filters and the page are held in the URL.
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Math.trunc(Number(search.get('page'))) || 1);

  const filters: Record<string, string> = {};
  for (const name of report.filters) {
    const value = search.get(name);
    if (value) filters[name] = value;
  }
  const reversed = Boolean(filters.from && filters.to && filters.from > filters.to);
  const { data, error, refetch } = useReportPreview(report.type, filters, page, !reversed);
  const download = useReportExport(report.type, filters);

  const change = (key: string, value: string) => {
    const params = new URLSearchParams(search);
    params.set('report', report.type);
    if (value) params.set(key, value);
    else params.delete(key);
    if (key !== 'page') params.delete('page');
    setSearch(params, { replace: key !== 'page' });
  };
  const clearFilters = () => setSearch({ report: report.type }, { replace: true });

  return (
    <div className="space-y-4">
      <ReportFilters report={report} values={filters} onChange={change} />
      {reversed ? (
        <Callout tone="danger">From date must be on or before To date.</Callout>
      ) : error ? (
        <LoadError
          title="Could not load report data"
          error={error}
          onRetry={() => void refetch()}
          hint="Your filters are preserved."
        />
      ) : !data ? (
        <LoadingState label="Loading report" />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {data.meta.total} {data.meta.total === 1 ? 'row' : 'rows'}
            </p>
            {mayExport && (
              <div className="flex gap-2">
                {(['csv', 'xlsx'] as const).map((format) => (
                  <Button
                    key={format}
                    variant="outline"
                    size="sm"
                    disabled={download.isPending || data.meta.total === 0}
                    onClick={() => download.mutate(format)}
                  >
                    <Download aria-hidden />
                    {format === 'csv' ? 'Download CSV' : 'Download Excel'}
                  </Button>
                ))}
              </div>
            )}
          </div>
          {data.meta.total === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No rows match these filters"
              description="Adjust the date range or clear your active filters to view report rows."
            >
              {Object.keys(filters).length > 0 && (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
            </EmptyState>
          ) : (
            <>
              <ReportTotals report={data.data} locale={organization.locale} />
              <ReportTable report={data.data} locale={organization.locale} />
            </>
          )}
          <Pagination
            page={page}
            pageSize={REPORT_PAGE_SIZE}
            total={data.meta.total}
            onPage={(next) => change('page', String(next))}
          />
        </>
      )}
    </div>
  );
}

export function ReportsPage() {
  const [search] = useSearchParams();
  const { role } = useProfile();
  const { data: catalog, error, refetch } = useReportCatalog();

  const report = catalog?.find((item) => item.type === search.get('report'));
  // The approver's reports leave payment amounts out (docs/21), so the page says so.
  const isApprover = role === 'APPROVER';

  return (
    <div className="space-y-4">
      <PageHeader
        title={report?.title ?? 'Reports'}
        description={
          report
            ? (reportDescription(report.type) ?? 'Amounts are totalled per currency.')
            : isApprover
              ? 'Invoice, duplicate and tax reports available for your Approver role.'
              : 'Filter, inspect and export financial reports as CSV or Excel. Amounts are totalled per currency.'
        }
      >
        {!report && isApprover && <StatusChip tone="neutral" label="Payment amounts omitted" />}
        {report && (
          <Button asChild variant="outline" size="sm">
            <Link to="/reports">
              <ArrowLeft aria-hidden />
              All reports
            </Link>
          </Button>
        )}
      </PageHeader>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !catalog ? (
        <CardGridSkeleton label="Loading reports" />
      ) : catalog.length === 0 ? (
        <EmptyState
          icon={ChartColumn}
          title="No reports are available to your role"
          description="Ask an administrator if you need access."
        />
      ) : report ? (
        // Filters differ per report, so a report starts with its own.
        <Report key={report.type} report={report} />
      ) : (
        <ReportCards catalog={catalog} />
      )}
    </div>
  );
}