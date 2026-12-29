import { Search } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/app/EmptyState';
import { StatusChip } from '@/components/app/StatusChip';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { ErrorState } from '@/components/QueryState';
import { TableCard } from '@/components/app/TableCard';
import { TableSkeleton, type SkeletonColumn } from '@/components/app/skeletons';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useProfile } from '@/features/auth/auth-context';
import { roleLabel } from '@/utils/role-label';
import { useMembers, USERS_PAGE_SIZE } from './api';
import { RoleAccessGuide } from './RoleAccessGuide';
import { SettingsLayout } from './SettingsLayout';
import { UserDialog, type UserDialogState } from './UserDialogs';

const USER_SKELETON_COLUMNS: SkeletonColumn[] = [
  { header: 'Name', bar: 'w-32' },
  { header: 'Email', bar: 'w-40' },
  { header: 'Role', pill: true },
  { header: 'Status', pill: true },
  { header: 'Actions', align: 'right', bar: 'w-16' },
];

export function UsersPage() {
  const { user } = useProfile();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState<UserDialogState>(null);
  const { data, error, refetch } = useMembers(page, q);

  return (
    <SettingsLayout>
      <PageHeader title="User management" description="Who can sign in to this organization.">
        <Button onClick={() => setDialog({ mode: 'create' })}>Add user</Button>
      </PageHeader>
      <Input
        type="search"
        aria-label="Search users"
        placeholder="Search by name or email"
        className="max-w-xs"
        value={q}
        onChange={(event) => {
          setQ(event.target.value);
          setPage(1);
        }}
      />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <TableSkeleton label="Loading users" columns={USER_SKELETON_COLUMNS} />
      ) : data.meta.total === 0 ? (
        <EmptyState
          icon={Search}
          title="No users match this search"
          description="Check the spelling, or clear the search to see everyone."
        >
          {q && (
            <Button
              variant="outline"
              onClick={() => {
                setQ('');
                setPage(1);
              }}
            >
              Clear search
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((member) => (
                <TableRow key={member.id}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <Avatar name={member.name} seed={member.id} />
                      {member.name}
                    </span>
                  </TableCell>
                  <TableCell>{member.email}</TableCell>
                  <TableCell>
                    <StatusChip tone="info" label={roleLabel(member.role)} />
                  </TableCell>
                  <TableCell>
                    <StatusChip
                      tone={member.isActive ? 'success' : 'neutral'}
                      label={member.isActive ? 'Active' : 'Inactive'}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Edit ${member.name}`}
                      onClick={() => setDialog({ mode: 'edit', member })}
                    >
                      Edit
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </TableCard>
          <Pagination
            page={page}
            pageSize={USERS_PAGE_SIZE}
            total={data.meta.total}
            onPage={setPage}
          />
        </>
      )}
      <RoleAccessGuide />
      <UserDialog state={dialog} currentUserId={user.id} onClose={() => setDialog(null)} />
    </SettingsLayout>
  );
}
