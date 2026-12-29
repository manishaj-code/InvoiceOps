import { cn } from 'cn';

const TINTS = [
  'bg-info-soft text-info-ink',
  'bg-success-soft text-success-ink',
  'bg-warning-soft text-warning-ink',
  'bg-danger-soft text-danger-ink',
  'bg-neutral-soft text-neutral-ink',
] as const;

/** Up to two initials. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const letters = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0];
  return letters.toUpperCase();
}

/** Initials on a tint that is stable for the same seed. */
export function Avatar({ name, seed = name, className }: { name: string; seed?: string; className?: string }) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      data-slot="avatar"
      // Drawn by CSS: the initials are decoration, so they must not count as visible text that
      // an enclosing button's accessible name has to contain (WCAG 2.5.3).
      data-initials={initials(name)}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold after:content-[attr(data-initials)]",
        TINTS[hash % TINTS.length],
        className,
      )}
    />
  );
}
