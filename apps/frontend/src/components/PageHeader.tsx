import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  count,
  children,
}: {
  title: string;
  description?: string;
  /** A total shown as a chip beside the title. */
  count?: number;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl leading-8 font-semibold tracking-tight">{title}</h1>
          {count !== undefined && (
            <span
              className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
              aria-label={`${count} in total`}
            >
              {count}
            </span>
          )}
        </div>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
