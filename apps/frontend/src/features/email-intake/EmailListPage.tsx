import { Mail } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadError } from '@/components/app/LoadError';
import { TableSkeleton } from '@/components/app/skeletons';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import type { EmailMessageView } from '@/types/email';
import { EMAIL_MESSAGE_STATUS_VALUES, type EmailMessageStatus } from '@/types/enums';
import {
  EMAIL_PAGE_SIZE,
  useEmailMessages,
  useEmailSettings,
  useMessageAction,
  type MessageAction,
} from './api';
import { CheckNowButton } from './CheckNowButton';
import { EmailMessageCard } from './EmailMessageCard';

const TABS: readonly { value: EmailMessageStatus; label: string; empty: string }[] = [
  { value: 'IMPORTED', label: 'Imported', empty: 'No emails have been imported' },
  { value: 'HELD', label: 'Held', empty: 'No emails are waiting for a decision' },
  { value: 'FAILED', label: 'Failed', empty: 'No emails have failed' },
  { value: 'IGNORED', label: 'Ignored', empty: 'No emails have been ignored' },
  { value: 'REJECTED', label: 'Rejected', empty: 'No emails have been rejected' },
  { value: 'PENDING', label: 'In progress', empty: 'No emails are being imported' },
];

const isStatus = (value: string | null): value is EmailMessageStatus =>
  (EMAIL_MESSAGE_STATUS_VALUES as readonly string[]).includes(value ?? '');

const DONE: Record<EmailMessageStatus, string> = {
  IMPORTED: 'Email imported',
  REJECTED: 'Email rejected',
  FAILED: 'The import failed',
  PENDING: 'The import will be tried again',
  HELD: 'Email held',
  IGNORED: 'Nothing in this email could be imported',
};

export function EmailListPage() {
  const { organization } = useProfile();
  const canManage = usePermission('email.manage');
  // Offered only while intake is running; the settings are an admin's to read.
  const { data: intake } = useEmailSettings(canManage);
  const [search, setSearch] = useSearchParams();
  const requested = search.get('status');
  const status = isStatus(requested) ? requested : 'IMPORTED';
  const page = Math.max(1, Number(search.get('page')) || 1);
  const { data, error, refetch } = useEmailMessages(status, page);
  const act = useMessageAction();
  const [rejecting, setRejecting] = useState<EmailMessageView | null>(null);

  const run = (action: MessageAction, id: string) =>
    act.mutate(
      { id, action },
      {
        onSuccess: (message) => {
          setRejecting(null);
          const text = DONE[message.status];
          if (message.status === 'FAILED') toast.error(message.reason ?? text);
          else toast.success(text);
        },
        onError: (failure) => {
          setRejecting(null);
          toast.error(failure.message);
        },
      },
    );

  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader
        title="Email imports"
        description="Emails read from your mailbox, newest first."
        count={data?.meta.total}
      >
        {canManage && (
          <Button variant="outline" asChild>
            <Link to="/settings/email-intake">Mailbox settings</Link>
          </Button>
        )}
        {intake?.enabled && intake.tested && <CheckNowButton />}
      </PageHeader>
      <SegmentedControl<EmailMessageStatus>
        label="Email status"
        options={TABS}
        value={status}
        onChange={(next) => setSearch({ status: next }, { replace: true })}
      />
      {error ? (
        <LoadError title="Could not load emails" error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <TableSkeleton
          label="Loading emails"
          columns={[
            { header: 'Email', bar: 'w-48' },
            { header: 'Files', bar: 'w-32' },
            { header: 'Status', pill: true },
          ]}
        />
      ) : data.meta.total === 0 ? (
        <EmptyState
          icon={Mail}
          title={TABS.find((tab) => tab.value === status)!.empty}
          description="Emails appear here after intake has checked the mailbox."
        />
      ) : (
        <>
          <ul className="space-y-3">
            {data.data.map((message) => (
              <EmailMessageCard
                key={message.id}
                message={message}
                locale={organization.locale}
                busy={act.isPending}
                onAction={(action, target) =>
                  action === 'reject' ? setRejecting(target) : run(action, target.id)
                }
              />
            ))}
          </ul>
          <Pagination
            page={page}
            pageSize={EMAIL_PAGE_SIZE}
            total={data.meta.total}
            onPage={(next) => setSearch({ status, page: String(next) })}
            noun="emails"
          />
        </>
      )}
      <ConfirmDialog
        open={rejecting !== null}
        title="Reject this email?"
        description={`Nothing is imported from "${rejecting?.subject || '(no subject)'}" sent by ${rejecting?.sender ?? ''}. This cannot be undone.`}
        confirmLabel="Reject email"
        pending={act.isPending}
        onClose={() => setRejecting(null)}
        onConfirm={() => rejecting && run('reject', rejecting.id)}
      />
    </div>
  );
}
