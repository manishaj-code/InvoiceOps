// Shared result constructors and tolerance arithmetic of the rules.
import { Money } from '../../common/money/money';
import type { RuleResult, RuleSeverity, ValidationInput } from './types';

type Extra = Pick<RuleResult, 'fieldKey' | 'expected' | 'actual'>;

export const passed = (
  code: string,
  severity: RuleSeverity,
  message: string,
  extra: Extra = {},
): RuleResult => ({ code, severity, status: 'PASSED', message, ...extra });

export const failed = (
  code: string,
  severity: RuleSeverity,
  message: string,
  extra: Extra = {},
): RuleResult => ({ code, severity, status: 'FAILED', message, ...extra });

export const skipped = (
  code: string,
  severity: RuleSeverity,
  message: string,
  extra: Extra = {},
): RuleResult => ({ code, severity, status: 'SKIPPED', message, ...extra });

export const money = (value: string): Money => Money.parse(value);

export const optional = (value: string | null): Money =>
  value === null ? Money.zero() : Money.parse(value);

export const sum = (values: string[]): Money =>
  values.reduce((total, value) => total.add(money(value)), Money.zero());

export const show = (value: Money, input: ValidationInput): string =>
  value.toString(input.settings.moneyScale);

/** Allowed difference for one line: the organization's rounding tolerance. */
export const lineTolerance = (input: ValidationInput): Money =>
  money(input.settings.roundingTolerance);

/** Per document, plus the same again for every line (docs/13). */
export const documentTolerance = (input: ValidationInput): Money =>
  input.lines.reduce(
    (total) => total.add(lineTolerance(input)),
    lineTolerance(input),
  );

export function within(a: Money, b: Money, tolerance: Money): boolean {
  const difference = a.cmp(b) >= 0 ? a.sub(b) : b.sub(a);
  return difference.cmp(tolerance) <= 0;
}

/** A comparison rule: PASSED or FAILED with what was expected and found. */
export function compare(
  code: string,
  severity: RuleSeverity,
  label: string,
  fieldKey: string,
  expected: Money,
  actual: Money,
  tolerance: Money,
  input: ValidationInput,
): RuleResult {
  const ok = within(expected, actual, tolerance);
  return (ok ? passed : failed)(
    code,
    severity,
    `${label} ${ok ? 'reconciles' : 'does not reconcile'}`,
    {
      fieldKey,
      expected: show(expected, input),
      actual: show(actual, input),
    },
  );
}
