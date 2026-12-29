import { useBreadcrumbLabel } from '@/layouts/breadcrumb-label';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { ErrorState } from '@/components/QueryState';
import { DetailSkeleton } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { formatDateTime } from '@/utils/format';
import {
  TRANSACTIONS_PAGE_SIZE,
  useConfirmExact,
  useDeleteStatement,
  useRunMatching,
  useStatement,
} from './api';
import { InvestigatePanel } from './InvestigatePanel';
import { RowErrors } from './PreviewTables';
import { StatementFilters } from './StatementFilters';
import { StatementSummary } from './StatementSummary';
import { TransactionWorkspace } from './TransactionWorkspace';

export function StatementPage() {
  const { statementId = '' } = useParams();
  const { organization } = useProfile();
  const { locale } = organization;
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Math.trunc(Number(search.get('page'))) || 1);
  const state = search.get('state') ?? '';
  const category = search.get('category') ?? '';
  const sort = search.get('sort') ?? '';
  const q = search.get('q') ?? '';
  const [text, setText] = useState(q);
  const typed = useDebouncedValue(text.trim(), 300);
  const selectedId = search.get('row') ?? '';
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [investigating, setInvestigating] = useState(false);
  const mayDelete = usePermission('bank.import');
  const navigate = useNavigate();
  const { data, error, refetch } = useStatement(statementId, {
    page,
    ...(state && { state }),
    ...(category && { category }),
    ...(sort && { sort }),
    ...(q && { q }),
  });
  const run = useRunMatching(statementId);
  useBreadcrumbLabel(data?.data.fileName);
  const confirmExact = useConfirmExact(statementId);
  const remove = useDeleteStatement(statementId);

  const change = (key: string, value: string) => {
    const params = new URLSearchParams(search);
    if (value) params.set(key, value);
    else params.delete(key);
    // Opening a row stays on the page; anything that changes the list closes it.
    if (key !== 'row') params.delete('row');
    if (key !== 'row' && key !== 'page') params.delete('page');
    setSearch(params, { replace: key !== 'page' });
  };
  // The typed search reaches the address bar, and so the server, once typing pauses.
  useEffect(() => {
    if (typed !== q) change('q', typed);
    // Only a change of the typed text should write; `change` is rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <DetailSkeleton label="Loading statement" />;

  const statement = data.data;
  const manual = statement.source === 'MANUAL';
  const exact = statement.summary.byClass.EXACT_MATCH;
  // Matched and part-matched rows hold confirmed matches, which block deletion.
  const confirmedRows = statement.summary.byState.MATCHED + statement.summary.byState.PARTIALLY_MATCHED;

  return (
    <div className="space-y-4">
      <Link to="/reconciliation" className="text-sm text-primary hover:underline">
        Back to reconciliation
      </Link>
      <PageHeader title={statement.fileName}>
        <Button variant="outline" disabled={run.isPending} onClick={() => run.mutate(undefined)}>
          {run.isPending ? 'Matching…' : statement.lastRun ? 'Run matching again' : 'Find matches'}
        </Button>
        <Button
          variant="outline"
          aria-pressed={investigating}
          onClick={() => setInvestigating(!investigating)}
        >
          Investigate unmatched rows
        </Button>
        {exact > 0 && (
          <Button disabled={confirmExact.isPending} onClick={() => setConfirmingAll(true)}>
            Confirm all exact ({exact})
          </Button>
        )}
        {mayDelete && manual && (
          <Button asChild variant="outline">
            <Link to={`/reconciliation/add?account=${encodeURIComponent(statement.accountLabel ?? '')}`}>
              Add transaction
            </Link>
          </Button>
        )}
        {mayDelete && (
          <Button
            variant="outline"
            disabled={remove.isPending || confirmedRows > 0}
            title={
              confirmedRows > 0
                ? `${confirmedRows} row(s) have confirmed matches. Reverse them before deleting.`
                : undefined
            }
            onClick={() => setDeleting(true)}
          >
            Delete statement
          </Button>
        )}
      </PageHeader>
      <p className="text-sm text-muted-foreground">
        {statement.accountLabel && `${statement.accountLabel} · `}
        {manual
          ? `${statement.importedRows} transactions entered by hand`
          : `${statement.importedRows} rows imported, ${statement.skippedRows} skipped`}
        {statement.lastRun &&
          ` · last matched ${formatDateTime(statement.lastRun.runAt, locale)}` +
            (statement.lastRun.runBy ? ` by ${statement.lastRun.runBy.name}` : '')}
      </p>
      <StatementSummary summary={statement.summary} locale={locale} />
      {statement.importErrors.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm">
            Rows skipped at import ({statement.importErrors.length})
          </summary>
          <RowErrors title="Skipped rows" errors={statement.importErrors} />
        </details>
      )}
      {investigating && <InvestigatePanel statementId={statementId} locale={locale} />}
      <StatementFilters
        summary={statement.summary}
        state={state}
        category={category}
        sort={sort}
        text={text}
        onChange={change}
        onText={setText}
      />
      {statement.transactions.length === 0 ? (
        <p className="text-muted-foreground">No transactions match these filters.</p>
      ) : (
        <TransactionWorkspace
          statementId={statementId}
          transactions={statement.transactions}
          selectedId={selectedId}
          onSelect={(id) => change('row', id)}
          locale={locale}
          manual={manual}
        />
      )}
      <Pagination
        page={page}
        pageSize={TRANSACTIONS_PAGE_SIZE}
        total={data.meta.total}
        onPage={(next) => change('page', String(next))}
      />
      <ConfirmDialog
        open={deleting}
        title="Delete this statement?"
        description={
          <>
            This removes {statement.fileName}, its {statement.importedRows}{' '}
            {manual ? 'transactions' : 'imported rows'} and all suggestions. Payments are not
            changed. The deletion is recorded in the audit log
            {manual ? '.' : ', and the file can be imported again afterwards.'}
          </>
        }
        confirmLabel="Delete statement"
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => void navigate('/reconciliation', { replace: true }),
            onSettled: () => setDeleting(false),
          })
        }
        onClose={() => setDeleting(false)}
      />
      <ConfirmDialog
        open={confirmingAll}
        title={`Confirm ${exact} exact ${exact === 1 ? 'match' : 'matches'}?`}
        description={
          <>
            This confirms only rows with an Exact suggested match at the full suggested amount. Rows
            where the payment or statement state changed since the last matching run are skipped.
            Each confirmed match is recorded individually in the audit log and can be reversed.
          </>
        }
        confirmLabel="Confirm all"
        pending={confirmExact.isPending}
        onConfirm={() =>
          confirmExact.mutate(undefined, { onSettled: () => setConfirmingAll(false) })
        }
        onClose={() => setConfirmingAll(false)}
      />
    </div>
  );
}
