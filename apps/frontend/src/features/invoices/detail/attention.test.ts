import { describe, expect, it } from 'vitest';
import type { RuleResult } from '@/types/review';
import { summariseAttention } from './attention';

const rule = (over: Partial<RuleResult>): RuleResult => ({
  code: 'F005',
  severity: 'ERROR',
  status: 'FAILED',
  message: 'Total does not match',
  ...over,
});

const summarise = (failedRules: RuleResult[] = [], pendingDuplicates = 0) =>
  summariseAttention({ failedRules, pendingDuplicates });

describe('summariseAttention', () => {
  it('is all zero when nothing is wrong', () => {
    expect(summarise()).toEqual({ errors: 0, warnings: 0, duplicates: 0, total: 0 });
  });

  it('counts errors, warnings and duplicates apart', () => {
    const result = summarise(
      [
        rule({}),
        rule({ code: 'M004', message: 'Currency is missing' }),
        rule({ code: 'R001', severity: 'WARNING', fieldKey: 'invoice.date' }),
      ],
      2,
    );

    expect(result).toEqual({ errors: 2, warnings: 1, duplicates: 2, total: 5 });
  });

  it('counts a missing mandatory value and a flagged reading once each, through their rules', () => {
    const result = summarise([
      rule({ code: 'M002', message: 'Invoice date is missing', fieldKey: 'invoice.date' }),
      rule({ code: 'R001', severity: 'WARNING', fieldKey: 'invoice.number' }),
    ]);

    expect(result.total).toBe(2);
  });

  it('ignores information-level and passed results', () => {
    expect(
      summarise([rule({ severity: 'INFO' }), rule({ status: 'PASSED' })]).total,
    ).toBe(0);
  });
});
