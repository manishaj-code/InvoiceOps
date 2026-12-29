import { Link, useNavigate } from 'react-router';
import { StatusChip } from '@/components/app/StatusChip';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useProfile } from '@/features/auth/auth-context';
import type { StatementListItem } from '@/types/reconciliation';
import { formatDate } from '@/utils/format';
import { useRunMatching } from './api';
import { exceptionCount } from './presentation';

/** One imported statement: how far matching has got and what is left to do. */
export function StatementCard({ statement }: { statement: StatementListItem }) {
  const { organization } = useProfile();
  const navigate = useNavigate();
  const run = useRunMatching(statement.id);
  const { summary } = statement;
  const open = `/reconciliation/${statement.id}`;

  return (
    <li className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link className="font-medium text-primary hover:underline" to={open}>
            {statement.fileName}
          </Link>
          <p className="text-xs text-muted-foreground">
            {statement.accountLabel ? `${statement.accountLabel} · ` : ''}
            {statement.source === 'MANUAL' ? 'Entered by hand since' : 'Imported'}{' '}
            {formatDate(statement.importedAt.slice(0, 10), organization.locale)}
          </p>
        </div>
        {!statement.lastRunAt ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Not matched yet</span>
            <Button
              size="sm"
              disabled={run.isPending}
              onClick={() => run.mutate(undefined, { onSuccess: () => void navigate(open) })}
            >
              {run.isPending ? 'Matching…' : 'Find matches'}
            </Button>
          </div>
        ) : (
          <Button asChild size="sm" variant="outline">
            <Link to={open}>{summary.byState.SUGGESTED > 0 ? 'Review matches' : 'Open statement'}</Link>
          </Button>
        )}
      </div>
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">Match progress</p>
        <Progress
          label={`${statement.fileName}: matched rows`}
          value={summary.byState.MATCHED}
          max={summary.transactions}
        />
        <p className="text-xs text-muted-foreground tabular-nums">
          <span>
            {summary.byState.MATCHED} of {summary.transactions} rows matched
          </span>
          {summary.transactions > 0 &&
            ` (${Math.round((summary.byState.MATCHED / summary.transactions) * 100)}%)`}
          {summary.byState.PARTIALLY_MATCHED > 0 &&
            ` · ${summary.byState.PARTIALLY_MATCHED} part matched`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <StatusChip tone="info" label={`To review ${summary.byState.SUGGESTED}`} />
        <StatusChip
          tone={exceptionCount(summary) > 0 ? 'warning' : 'neutral'}
          label={`Exceptions ${exceptionCount(summary)}`}
        />
        <StatusChip tone="neutral" label={`Money in ${summary.creditsForReview}`} />
        {statement.source === 'MANUAL' && <StatusChip tone="info" label="Manual" />}
      </div>
    </li>
  );
}
