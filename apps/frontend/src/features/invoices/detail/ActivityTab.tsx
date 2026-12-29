import { ErrorState, LoadingState } from '@/components/QueryState';
import type { ProcessingStatus } from '@/types/enums';
import { enumLabel, formatDateTime } from '@/utils/format';
import type { ActivityItem } from '@/types/invoices';
import { useInvoiceActivity } from '../api';

/** "invoice.process_queued" → "Invoice process queued". */
const actionLabel = (action: string) => enumLabel(action.replaceAll('.', '_'));

function Timeline({
  label,
  items,
  locale,
}: {
  label: string;
  items: ActivityItem[];
  locale: string;
}) {
  return (
    <ol aria-label={label} className="space-y-3 border-l pl-4 text-sm">
      {items.map((item) => (
        <li key={item.id}>
          <p className="font-medium">{actionLabel(item.action)}</p>
          <p className="text-muted-foreground">
            {item.actor?.name ?? 'System'} · {formatDateTime(item.createdAt, locale)}
          </p>
          {item.comment && <p>{item.comment}</p>}
        </li>
      ))}
    </ol>
  );
}

export function ActivityTab({
  invoiceId,
  status,
  locale,
}: {
  invoiceId: string;
  status: ProcessingStatus;
  locale: string;
}) {
  const { data, error, refetch } = useInvoiceActivity(invoiceId, status);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <LoadingState label="Loading activity" />;
  if (data.length === 0) {
    return <p className="text-sm text-muted-foreground">No activity recorded yet.</p>;
  }
  const approvals = data.filter((item) => item.source === 'APPROVAL');
  return (
    <div className="space-y-5">
      {approvals.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-medium">Approval history</h2>
          <Timeline label="Approval history" items={approvals} locale={locale} />
        </section>
      )}
      <section className="space-y-2">
        <h2 className="font-medium">All activity</h2>
        <Timeline label="Activity" items={data} locale={locale} />
      </section>
    </div>
  );
}
