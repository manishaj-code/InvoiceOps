import { AlertTriangle, Check, Minus } from 'lucide-react';
import type { MatchReason } from '@/types/reconciliation';

/** Signals that warn or explain rather than count towards the score. */
const NOTES = ['duplicate', 'ambiguous', 'combined', 'manual'];

/** The factors behind a match, each with the points it earned out of what it could. */
export function ReasonList({ reasons }: { reasons: MatchReason[] }) {
  return (
    <ul aria-label="Reasons" className="space-y-1 text-sm">
      {reasons.map((reason) => {
        const isNote = NOTES.includes(reason.signal);
        const Icon = isNote ? AlertTriangle : reason.matched ? Check : Minus;
        return (
          <li key={reason.signal} className="flex items-start gap-2">
            <Icon
              aria-hidden
              className={`mt-0.5 size-4 shrink-0 ${
                isNote
                  ? 'text-amber-600'
                  : reason.matched
                    ? 'text-primary'
                    : 'text-muted-foreground'
              }`}
            />
            <span className={reason.matched ? 'flex-1' : 'flex-1 text-muted-foreground'}>
              <span className="sr-only">
                {isNote ? 'Note: ' : reason.matched ? 'Matched: ' : 'Not matched: '}
              </span>
              {reason.detail}
            </span>
            {reason.max !== undefined && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {reason.weight} / {reason.max}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
