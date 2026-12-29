// Runs every rule of docs/13 and derives the invoice status. Pure.
import type { ValidationStatus } from '@prisma/client';
import {
  balanceDueCheck,
  grandTotalCheck,
  lineTotals,
  subtotalMatchesLines,
  taxableAmountCheck,
  taxTotalCheck,
} from './rules/arithmetic';
import { currencyConsistency } from './rules/currency';
import {
  dueDateOrder,
  lineItemsRequired,
  mandatoryFields,
  positiveTotal,
  readableDates,
} from './rules/mandatory';
import { confidenceReview, isMandatoryFieldKey } from './rules/review';
import {
  gstComponents,
  gstinSyntax,
  gstPlaceOfSupply,
  taxRates,
} from './rules/tax';
import type { Rule, RuleResult, ValidationInput } from './rules/types';

const RULES: readonly Rule[] = [
  mandatoryFields,
  lineItemsRequired,
  dueDateOrder,
  readableDates,
  lineTotals,
  subtotalMatchesLines,
  taxableAmountCheck,
  taxTotalCheck,
  grandTotalCheck,
  balanceDueCheck,
  currencyConsistency,
  positiveTotal,
  taxRates,
  gstComponents,
  gstinSyntax,
  gstPlaceOfSupply,
  confidenceReview,
];

export function aggregateStatus(results: RuleResult[]): ValidationStatus {
  const failures = results.filter((r) => r.status === 'FAILED');
  if (failures.some((r) => r.severity === 'ERROR')) return 'INVALID';
  const unsure = failures.some(
    (r) => r.code === 'R001' && isMandatoryFieldKey(r.fieldKey ?? ''),
  );
  if (unsure) return 'NEEDS_REVIEW';
  return failures.some((r) => r.severity === 'WARNING') ? 'WARNING' : 'VALID';
}

export function validate(input: ValidationInput): {
  status: ValidationStatus;
  results: RuleResult[];
} {
  const results = RULES.flatMap((rule) => rule(input));
  return { status: aggregateStatus(results), results };
}
