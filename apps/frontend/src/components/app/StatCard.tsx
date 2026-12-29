import { cn } from 'cn';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/card';
import { TONE_CLASSES, type Tone } from './status-tones';

/** One headline figure. A list of values shows one line per currency. */
export function StatCard({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'info',
  href,
}: {
  label: string;
  value: string | string[];
  caption?: string;
  icon: LucideIcon;
  tone?: Tone;
  /** Makes the whole card a link to the list the figure summarises. */
  href?: string;
}) {
  const lines = Array.isArray(value) ? value : [value];
  const body = (
    <Card
      className={cn(
        'h-full justify-start gap-4 p-5',
        href && 'transition-colors hover:border-primary/40',
      )}
    >
      <div className="flex items-center justify-between">
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-md',
            TONE_CLASSES[tone],
          )}
        >
          <Icon aria-hidden className="size-5" />
        </span>
        {href && <ArrowUpRight aria-hidden className="size-4 text-muted-foreground" />}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {lines.map((line) => (
          <p key={line} className="text-2xl font-semibold tabular-nums">
            {line}
          </p>
        ))}
        {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
      </div>
    </Card>
  );
  return href ? (
    <Link
      to={href}
      className="block h-full rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none"
    >
      {body}
    </Link>
  ) : (
    body
  );
}
