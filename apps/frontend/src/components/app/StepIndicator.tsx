import { cn } from 'cn';
import { Check } from 'lucide-react';

/**
 * The steps of a short guided task. `current` is the 0-based step being worked on;
 * a step before it is done, and a `current` past the last step marks all done.
 */
export function StepIndicator({
  steps,
  current,
  label,
}: {
  steps: readonly string[];
  current: number;
  label: string;
}) {
  return (
    <ol aria-label={label} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={step}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2 font-medium',
              active ? 'text-foreground' : done ? 'text-success-ink' : 'text-muted-foreground',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'flex size-6 items-center justify-center rounded-full text-xs',
                done && 'bg-success-soft text-success-ink',
                active && 'bg-primary text-primary-foreground',
                !done && !active && 'bg-neutral-soft text-neutral-ink',
              )}
            >
              {done ? <Check className="size-3.5" /> : index + 1}
            </span>
            {step}
            {done && <span className="sr-only"> (done)</span>}
            {index < steps.length - 1 && (
              <span aria-hidden className="text-muted-foreground">
                ›
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
