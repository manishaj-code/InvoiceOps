import { cn } from 'cn';
import { ChevronRight, CircleCheck } from 'lucide-react';
import { Link } from 'react-router';
import { TONE_CLASSES } from '@/components/app/status-tones';
import type { ActionItem } from './needs-action';

function Item({ item }: { item: ActionItem }) {
  const clear = item.count === 0;
  const Icon = clear ? CircleCheck : item.icon;
  const linked = !clear && item.href !== null;
  const card = cn(
    'flex h-full items-center justify-between gap-3 rounded-lg border bg-card p-4',
    linked && 'transition-colors hover:border-primary/40',
  );
  const body = (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-md',
            TONE_CLASSES[clear ? 'success' : item.tone],
          )}
        >
          <Icon aria-hidden className="size-4" />
        </span>
        <div className="min-w-0">
          {clear ? (
            <p className="text-sm font-medium text-success-ink">All clear</p>
          ) : (
            <p className="text-base leading-6 font-semibold tabular-nums">{item.count}</p>
          )}
          <p className="text-xs leading-4 font-medium text-muted-foreground" title={item.caption}>
            {item.label}
          </p>
        </div>
      </div>
      {linked && <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  return linked && item.href ? (
    <Link
      to={item.href}
      className={cn(card, 'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50')}
    >
      {body}
    </Link>
  ) : (
    <div className={card}>{body}</div>
  );
}

/** Separate cards, so it reads as a to-do list and not as a second row of figures. */
export function NeedsActionRow({ items }: { items: ActionItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold">Needs your action</h2>
      <ul
        aria-label="Needs your action"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]"
      >
        {items.map((item) => (
          <li key={item.key} className="min-w-0">
            <Item item={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}
