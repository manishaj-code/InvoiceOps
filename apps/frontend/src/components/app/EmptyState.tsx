import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Why a list is empty and what to do next; replaces a bare muted sentence. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** Actions, such as a button that fixes the emptiness. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-info-soft text-info-ink">
        <Icon aria-hidden className="size-5" />
      </span>
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {children && <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
