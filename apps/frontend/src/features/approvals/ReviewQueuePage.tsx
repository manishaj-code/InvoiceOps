/** The invoices waiting for this user: to approve, or to review and submit. */
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/app/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { LoadError } from '@/components/app/LoadError';
import { TableCard } from '@/components/app/TableCard';
import { TableSkeleton, type SkeletonColumn } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useProfile, usePermission } from '@/features/auth/auth-context';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import type { QueueRow, ReviewQueue } from '@/types/approvals';
import { QUEUE_PAGE_SIZE, useReviewCounts, useReviewQueue } from './api';
import { QueuePreviewSheet } from './QueuePreviewSheet';
import { QueueTable } from './QueueTable';

const QUEUE_SKELETON_COLUMNS: SkeletonColumn[] = [
  { header: 'Invoice', bar: 'w-20' },
  { header: 'Vendor', bar: 'w-32' },
  { header: 'Invoice date', bar: 'w-20' },
  { header: 'Total', align: 'right', bar: 'w-24' },
  { header: 'Checks', pill: true },
  { header: 'Waiting', bar: 'w-16' },
  { header: 'Actions', align: 'right', bar: 'w-16' },
];

const QUEUE_LABELS: Record<ReviewQueue, string> = {
  approver: 'Waiting for approval',
  accountant: 'Needs review',
};

const EMPTY_COPY: Record<ReviewQueue, string> = {
  approver: 'No invoices are waiting for your approval right now.',
  accountant: 'No invoices are waiting for field review or duplicate resolution right now.',
};

function Queue({ queue }: { queue: ReviewQueue }) {
  const { organization } = useProfile();
  const mayApprove = usePermission('invoice.approve');
  const [preview, setPreview] = useState<QueueRow | null>(null);
  // Held in the URL so a view survives reload and can be shared.
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Math.trunc(Number(search.get('page'))) || 1);
  const text = search.get('q') ?? '';
  const q = useDebouncedValue(text, 300).trim();
  const { data, error, refetch } = useReviewQueue(queue, page, q);

  const change = (key: 'q' | 'page', value: string) => {
    const params = new URLSearchParams(search);
    if (value) params.set(key, value);
    else params.delete(key);
    if (key === 'q') params.delete('page');
    setSearch(params, { replace: key === 'q' });
  };

  return (
    <div className="space-y-4">
      <Input
        type="search"
        className="max-w-sm"
        aria-label="Search the queue"
        placeholder="Invoice number or vendor"
        value={text}
        onChange={(event) => change('q', event.target.value)}
      />
      {error ? (
        <LoadError title="Could not load the review queue" error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <TableSkeleton label="Loading the queue" columns={QUEUE_SKELETON_COLUMNS} />
      ) : data.data.length === 0 ? (
        q ? (
          <p className="text-muted-foreground">No invoices match this search.</p>
        ) : (
          <EmptyState
            icon={CircleCheck}
            title="You're all caught up"
            description={EMPTY_COPY[queue]}>
            <Button asChild variant="outline">
              <Link to="/invoices">View all invoices</Link>
            </Button>
          </EmptyState>
        )
      ) : (
        <TableCard>
          <QueueTable
            queue={queue}
            rows={data.data}
            locale={organization.locale}
            canDecide={queue === 'approver' && mayApprove}
            onPreview={setPreview}
          />
        </TableCard>
      )}
      <QueuePreviewSheet row={preview} locale={organization.locale} onClose={() => setPreview(null)} />
      {data && !error && (
        <Pagination
          page={page}
          pageSize={QUEUE_PAGE_SIZE}
          total={data.meta.total}
          onPage={(next) => change('page', String(next))}
        />
      )}
    </div>
  );
}

export function ReviewQueuePage() {
  const mayApprove = usePermission('invoice.approve');
  const mayReview = usePermission('invoice.correct');
  const [search, setSearch] = useSearchParams();
  const counts = useReviewCounts().data;

  const queues: ReviewQueue[] = [];
  if (mayApprove) queues.push('approver');
  if (mayReview) queues.push('accountant');
  const requested = search.get('queue');
  const active = queues.find((queue) => queue === requested) ?? queues[0];

  return (
    <div className="space-y-4">
      <PageHeader title="Review queue" description="Longest waiting first." />
      {queues.length > 1 && active && (
        <SegmentedControl
          label="Queue"
          value={active}
          // A new queue starts on its first page, without the old search.
          onChange={(queue) => setSearch({ queue })}
          options={queues.map((queue) => ({
            value: queue,
            label: `${QUEUE_LABELS[queue]}${counts ? ` (${counts[queue] ?? 0})` : ''}`,
          }))}
        />
      )}
      {active ? (
        <Queue key={active} queue={active} />
      ) : (
        <p className="text-muted-foreground">Your role does not work a review queue.</p>
      )}
    </div>
  );
}
