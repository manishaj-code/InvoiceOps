import { cn } from 'cn';
import type { ReactNode } from 'react';

export interface Fact {
  label: string;
  value: ReactNode;
}

/** Labelled facts about one record, as a definition list inside a card-like frame. */
export function FactList({
  facts,
  columns = 3,
  label,
  className,
}: {
  facts: Fact[];
  columns?: 2 | 3;
  /** Accessible name of the list. */
  label?: string;
  className?: string;
}) {
  return (
    <dl
      aria-label={label}
      className={cn(
        'grid gap-x-6 gap-y-3 rounded-xl border bg-card p-4 text-sm shadow-sm',
        columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
        className,
      )}
    >
      {facts.map(({ label: name, value }) => (
        <div key={name} className="min-w-0">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="break-words tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
