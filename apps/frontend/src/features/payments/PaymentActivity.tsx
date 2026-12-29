import {
  ArrowLeftRight,
  Ban,
  CircleDot,
  Link2,
  Undo2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import type { PaymentDetail } from '@/types/payments';
import { enumLabel, formatDateTime } from '@/utils/format';

type Tone = 'success' | 'danger' | 'warning' | 'neutral';

interface ActionStyle {
  icon: LucideIcon;
  tone: Tone;
}

/** Icon and colour per audit action; unknown actions fall back to a neutral dot. */
const ACTION_STYLES: Record<string, ActionStyle> = {
  'payment.create': { icon: Wallet, tone: 'success' },
  'payment.void': { icon: Ban, tone: 'danger' },
  'allocation.create': { icon: Link2, tone: 'success' },
  'allocation.reverse': { icon: Undo2, tone: 'warning' },
  'adjustment.create': { icon: ArrowLeftRight, tone: 'neutral' },
};

const FALLBACK_STYLE: ActionStyle = { icon: CircleDot, tone: 'neutral' };

const TONE_CLASSES: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
  warning: 'bg-amber-50 text-amber-700 ring-amber-200',
  neutral: 'bg-muted text-muted-foreground ring-border',
};

const actionLabel = (action: string) => enumLabel(action.replace('.', ' '));

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

/** Vertical timeline of the audit trail, newest entry first as the API returns it. */
export function PaymentActivity({
  activity,
  locale,
}: {
  activity: PaymentDetail['activity'];
  locale: string;
}) {
  if (activity.length === 0) {
    return <p className="text-sm text-muted-foreground">No activity recorded yet.</p>;
  }
  return (
    <ol aria-label="Payment activity" className="relative">
      {activity.map((entry, index) => {
        const { icon: Icon, tone } = ACTION_STYLES[entry.action] ?? FALLBACK_STYLE;
        const actor = entry.actor?.name ?? 'System';
        const last = index === activity.length - 1;
        return (
          <li key={entry.id} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && (
              <span
                aria-hidden="true"
                className="absolute left-4 top-9 bottom-0 w-px -translate-x-1/2 bg-border"
              />
            )}
            <span
              className={cn(
                'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-1',
                TONE_CLASSES[tone],
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-4 gap-y-1 pt-1">
              <div className="min-w-0">
                <p className="text-sm font-medium">{actionLabel(entry.action)}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className="flex size-4 items-center justify-center rounded-full bg-muted text-[9px] font-semibold"
                  >
                    {entry.actor ? initials(actor) : 'S'}
                  </span>
                  {actor}
                </p>
              </div>
              <time
                dateTime={entry.createdAt}
                className="text-xs text-muted-foreground tabular-nums"
              >
                {formatDateTime(entry.createdAt, locale)}
              </time>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
