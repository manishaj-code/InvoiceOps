import type { ReactNode } from 'react';

/** The bordered surface a list table sits on; the matching loading state is TableSkeleton. */
export function TableCard({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-xl border bg-card">{children}</div>;
}