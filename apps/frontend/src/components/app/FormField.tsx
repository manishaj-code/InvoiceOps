import { cn } from 'cn';
import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';

/**
 * A label above one control, with optional help and error text underneath.
 * The caller owns the control and its `id`; this only lays them out.
 */
export function FormField({
  id,
  label,
  hint,
  error,
  hideLabel = false,
  className,
  children,
}: {
  /** The `id` of the control inside, so the label is bound to it. */
  id: string;
  label: string;
  hint?: string;
  error?: string;
  hideLabel?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id} className={cn('leading-5', hideLabel && 'sr-only')}>
        {label}
      </Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
