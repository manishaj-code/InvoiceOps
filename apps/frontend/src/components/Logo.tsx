import { cn } from 'cn';

/** Original InvoiceOps mark (document with a rising check) and wordmark. */
export function Logo({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 32 32" className="size-8" fill="none" aria-hidden="true">
        <path
          d="M19 3H7a2 2 0 0 0-2 2v22a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V15"
          className={inverse ? 'stroke-white' : 'stroke-navy'}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M10 11h6"
          className={inverse ? 'stroke-white' : 'stroke-navy'}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="m10 20 5 4L28 6m0 0h-7m7 0v7"
          className={inverse ? 'stroke-blue-400' : 'stroke-primary'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className={cn('text-lg font-bold tracking-tight', inverse ? 'text-white' : 'text-navy')}>
        Invoice<span className={inverse ? 'text-blue-400' : 'text-primary'}>Ops</span>
      </span>
    </span>
  );
}
