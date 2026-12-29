/** Actionable counts only (docs/19): the review queues this user works. */
import { Bell } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useReviewCounts } from '@/features/approvals/api';
import { usePermission } from '@/features/auth/auth-context';
import type { ReviewQueue } from '@/types/approvals';

const ITEMS: readonly [ReviewQueue, string, string][] = [
  ['approver', 'waiting for your approval', 'Submitted invoices that need your decision'],
  ['accountant', 'waiting for review', 'Low-confidence values or failed checks to look at'],
];

export function NotificationBell() {
  const mayView = usePermission('invoice.view');
  const counts = useReviewCounts(mayView).data;
  if (!mayView) return null;

  const total = counts?.total ?? 0;
  const pending = ITEMS.filter(([queue]) => (counts?.[queue] ?? 0) > 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative border"
          aria-label={total ? `Notifications: ${total} waiting` : 'Notifications'}
        >
          <Bell aria-hidden="true" />
          {total > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-medium text-white tabular-nums"
            >
              {total > 99 ? '99+' : total}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="flex items-center justify-between">
          Action required
          {total > 0 && (
            <span className="text-xs font-normal text-muted-foreground">
              {total} {total === 1 ? 'item' : 'items'}
            </span>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {pending.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">
            {counts ? 'Nothing needs your action.' : 'Counts are not available.'}
          </p>
        ) : (
          pending.map(([queue, label, detail]) => (
            <DropdownMenuItem key={queue} asChild className="items-start">
              <Link to={`/reviews?queue=${queue}`} className="flex-col gap-0.5">
                <span className="font-medium">
                  {counts?.[queue]} {label}
                </span>
                <span className="text-xs text-muted-foreground">{detail}</span>
                <span className="text-xs font-medium text-primary">Open review queue</span>
              </Link>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
