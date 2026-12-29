import { describe, expect, it } from 'vitest';
import { compareAmounts, fromCents, parseCents } from '@/utils/money';
import {
  availableFor,
  checkAllocations,
  suggestedAmount,
  toAllocationRequest,
  type AllocationDraft,
} from './allocation-math';

const none = { allow: false, reason: '' };
const row = (key: number, invoiceId: string, amount: string): AllocationDraft => ({
  key,
  invoiceId,
  amount,
});
const owed = new Map([
  ['a', '0.20'],
  ['b', '100.00'],
]);

describe('money', () => {
  it('reads and writes decimal strings without floats', () => {
    expect(parseCents('9007199254740993.07')).toBe(900719925474099307n);
    expect(fromCents(900719925474099307n)).toBe('9007199254740993.07');
    expect(parseCents('12.')).toBe(1200n);
    expect(fromCents(5n)).toBe('0.05');
    expect(fromCents(-150n)).toBe('-1.50');
    expect(compareAmounts('10.5', '10.50')).toBe(0);
  });

  it('refuses text that is not an amount', () => {
    for (const bad of ['', '1.234', '1,000', '1e3', 'abc', '-1']) {
      expect(parseCents(bad)).toBeNull();
    }
    expect(parseCents('-1', { signed: true })).toBe(-100n);
  });
});

describe('checkAllocations', () => {
  it('adds exactly and reports what is left', () => {
    const rows = [row(0, 'a', '0.10'), row(1, 'b', '0.20')];
    const check = checkAllocations(30n, rows, owed, none);
    expect(check).toMatchObject({ allocated: 30n, remaining: 0n, blocker: null, overpays: false });
  });

  it('blocks allocating more than is available', () => {
    const check = checkAllocations(5000n, [row(0, 'b', '50.01')], owed, none);
    expect(check.blocker).toBe('The allocations exceed the available amount by 0.01');
  });

  it('needs both consent and a reason to overpay an invoice', () => {
    const rows = [row(0, 'a', '0.21')];
    expect(checkAllocations(100n, rows, owed, none).blocker).toContain(
      'more than the invoice owes',
    );
    expect(checkAllocations(100n, rows, owed, { allow: true, reason: ' ' }).blocker).toContain(
      'reason',
    );
    const allowed = { allow: true, reason: 'Rounded up' };
    const check = checkAllocations(100n, rows, owed, allowed);
    expect(check.blocker).toBeNull();
    expect(toAllocationRequest(rows, check, allowed)).toEqual({
      allocations: [{ invoiceId: 'a', amount: '0.21' }],
      allowOverpayment: true,
      reason: 'Rounded up',
    });
  });

  it('explains each bad row', () => {
    const rows = [
      row(0, '', '1'),
      row(1, 'a', '0'),
      row(2, 'a', '1'),
      row(3, 'b', '1.005'),
      row(4, 'unknown', '1'),
    ];
    expect(checkAllocations(null, rows, owed, none).rowErrors).toEqual([
      'Choose an invoice',
      'The amount must be above zero',
      'This invoice is already listed',
      'Enter an amount with at most 2 decimals',
      'Checking what is outstanding…',
    ]);
  });

  it('suggests what is owed, limited to what the row may still use', () => {
    const rows = [row(0, 'a', '30'), row(1, 'b', '')];
    const free = availableFor(5000n, rows, 1);
    expect(free).toBe(2000n);
    expect(suggestedAmount('100.00', free)).toBe('20.00');
    expect(suggestedAmount('5.00', free)).toBe('5.00');
    expect(suggestedAmount('0.00', free)).toBe('');
  });
});
