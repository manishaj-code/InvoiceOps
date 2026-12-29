import { cn } from 'cn';
import {
  Circle,
  CircleAlert,
  CircleCheck,
  Info,
  Loader,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { enumLabel } from '@/utils/format';
import { TONE_CLASSES, toneOf, type Tone } from './status-tones';

const ICONS: Record<Tone, LucideIcon> = {
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
  info: Info,
  neutral: Circle,
};

/**
 * A status spelled out in words with an icon; colour only reinforces it.
 * An unknown value is shown neutral, so a new backend enum cannot break a screen.
 */
export function StatusChip({
  status,
  label,
  tone,
  className,
}: {
  status?: string;
  /** Overrides the text derived from `status`. */
  label?: string;
  /** Overrides the tone derived from `status`. */
  tone?: Tone;
  className?: string;
}) {
  const resolved = tone ?? toneOf(status ?? '');
  const running = status === 'PROCESSING' || status === 'RUNNING';
  const Icon = running ? Loader : ICONS[resolved];
  return (
    <span
      data-slot="status-chip"
      data-tone={resolved}
      className={cn(
        'inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASSES[resolved],
        className,
      )}
    >
      <Icon aria-hidden className={cn('size-3.5', running && 'animate-spin')} />
      {label ?? enumLabel(status ?? '')}
    </span>
  );
}
