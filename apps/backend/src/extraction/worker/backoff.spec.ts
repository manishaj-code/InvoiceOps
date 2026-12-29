import { backoffMs, BACKOFF_MAX_MS, pollDelayMs } from './backoff';
import { rawTable } from '../../prisma/raw-table';

describe('backoffMs', () => {
  it('doubles from the base and stops at the cap', () => {
    expect([1, 2, 3, 4].map((n) => backoffMs(n))).toEqual([
      5_000, 10_000, 20_000, 40_000,
    ]);
    expect(backoffMs(30)).toBe(BACKOFF_MAX_MS);
    expect(backoffMs(0)).toBe(5_000);
  });
});

describe('pollDelayMs', () => {
  it('grows from 2s to 30s with bounded jitter', () => {
    const middle = () => 0.5;
    expect([0, 4_000, 90_000].map((ms) => pollDelayMs(ms, middle))).toEqual([
      2_000, 4_000, 30_000,
    ]);
    expect(pollDelayMs(10_000, () => 0)).toBe(8_000);
    expect(pollDelayMs(10_000, () => 1)).toBe(12_000);
  });
});

describe('rawTable', () => {
  it('qualifies the table with the URL schema and refuses unsafe names', () => {
    expect(rawTable('postgresql://u:p@h/db', 'ProcessingJob').sql).toBe(
      '"public"."ProcessingJob"',
    );
    expect(
      rawTable('postgresql://u:p@h/db?schema=t_1', 'ProcessingJob').sql,
    ).toBe('"t_1"."ProcessingJob"');
    expect(() =>
      rawTable('postgresql://u:p@h/db?schema=a"b', 'ProcessingJob'),
    ).toThrow();
  });
});
