/**
 * How much on one invoice needs a person (docs/ui-ux-redesign/06 S6). Counts only: the issues
 * themselves are written out once, in the Validation tab (the single source), and pending
 * duplicates in the Duplicates tab. The summary never repeats an issue's text.
 */
import type { RuleResult } from '@/types/review';

export interface AttentionSummary {
  /** Failed rules of severity ERROR. */
  errors: number;
  /** Failed rules of severity WARNING (readings flagged for review are among them). */
  warnings: number;
  /** Possible duplicates awaiting a decision. */
  duplicates: number;
  /** Zero means nothing needs attention. */
  total: number;
}

export interface AttentionInput {
  failedRules: RuleResult[];
  pendingDuplicates: number;
}

export function summariseAttention({
  failedRules,
  pendingDuplicates,
}: AttentionInput): AttentionSummary {
  const count = (severity: RuleResult['severity']) =>
    failedRules.filter((rule) => rule.status === 'FAILED' && rule.severity === severity).length;
  const errors = count('ERROR');
  const warnings = count('WARNING');
  return {
    errors,
    warnings,
    duplicates: pendingDuplicates,
    total: errors + warnings + pendingDuplicates,
  };
}
