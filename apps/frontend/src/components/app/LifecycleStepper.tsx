import { cn } from 'cn';
import { Check, X } from 'lucide-react';
import type { ApprovalStatus, PaymentStatus, ProcessingStatus, ReviewStatus } from '@/types/enums';

export type StepState = 'done' | 'current' | 'upcoming' | 'blocked';

export interface LifecycleInput {
  processing: ProcessingStatus;
  review: ReviewStatus;
  approval: ApprovalStatus;
  payment: PaymentStatus;
}

const LABELS = ['Uploaded', 'Processed', 'Reviewed', 'Approved', 'Paid'] as const;

/** Derives the five steps from the invoice's own statuses; nothing is inferred beyond them. */
export function lifecycleSteps(input: LifecycleInput): { label: string; state: StepState }[] {
  const failed = input.processing === 'FAILED';
  const rejected = input.approval === 'REJECTED';
  const done = [
    true,
    input.processing === 'SUCCEEDED',
    input.review === 'REVIEWED',
    input.approval === 'APPROVED',
    input.payment === 'PAID' || input.payment === 'OVERPAID',
  ];
  const firstOpen = done.indexOf(false);
  return LABELS.map((label, index) => {
    if (failed && index === 1) return { label, state: 'blocked' as const };
    if (rejected && index === 3) return { label: 'Rejected', state: 'blocked' as const };
    if (done[index]) return { label, state: 'done' as const };
    return { label, state: index === firstOpen ? ('current' as const) : ('upcoming' as const) };
  });
}

export function LifecycleStepper(props: LifecycleInput) {
  return (
    <ol aria-label="Invoice progress" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {lifecycleSteps(props).map((step, index) => (
        <li
          key={step.label}
          aria-current={step.state === 'current' ? 'step' : undefined}
          className={cn(
            'flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium',
            step.state === 'done' && 'bg-success-soft text-success-ink',
            step.state === 'current' && 'bg-info-soft text-info-ink',
            step.state === 'blocked' && 'bg-danger-soft text-danger-ink',
            step.state === 'upcoming' && 'bg-neutral-soft text-neutral-ink',
          )}
        >
          {step.state === 'done' && <Check aria-hidden className="size-3" />}
          {step.state === 'blocked' && <X aria-hidden className="size-3" />}
          {step.label}
          <span className="sr-only">
            {step.state === 'done' ? ' (done)' : step.state === 'blocked' ? ' (stopped)' : ''}
          </span>
          {index < 4 && <span aria-hidden className="ml-1 text-muted-foreground">›</span>}
        </li>
      ))}
    </ol>
  );
}
