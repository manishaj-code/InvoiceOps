import { cn } from 'cn';
import type { ReactNode } from 'react';
import { TONE_CLASSES, type Tone } from './status-tones';

/** An inline message. Errors are announced at once; the rest politely. */
export function Callout({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('space-y-1 rounded-lg px-3 py-2 text-sm', TONE_CLASSES[tone], className)}
    >
      {title && <p className="font-medium">{title}</p>}
      {children && <div>{children}</div>}
    </div>
  );
}
