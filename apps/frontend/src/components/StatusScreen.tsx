import { cn } from 'cn';
import type { LucideIcon } from 'lucide-react';
import { OctagonAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { TONE_CLASSES, type Tone } from '@/components/app/status-tones';

/**
 * Centred card for 403, 404 and failure states: tone icon, title, explanation, actions and
 * optional technical details (docs/ui-ux-redesign, Stitch status screens).
 */
export function StatusScreen({
  title,
  message,
  icon: Icon = OctagonAlert,
  tone = 'danger',
  details,
  children,
}: {
  title: string;
  message: string;
  icon?: LucideIcon;
  tone?: Tone;
  /** Shown under a "Technical details" disclosure, for support. */
  details?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="mx-auto my-12 flex w-full max-w-md flex-col items-center gap-4 rounded-lg border bg-card p-8 text-center">
      <span
        className={cn('flex size-12 items-center justify-center rounded-full', TONE_CLASSES[tone])}
      >
        <Icon aria-hidden className="size-6" />
      </span>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
      {children && <div className="flex flex-wrap justify-center gap-2">{children}</div>}
      {details && (
        <details className="w-full border-t pt-4 text-left">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
            Technical details
          </summary>
          <div className="mt-2.5 space-y-1 rounded-md border bg-muted p-3 text-xs tabular-nums">
            {details}
          </div>
        </details>
      )}
    </section>
  );
}
